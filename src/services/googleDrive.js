

import { registerPlugin } from '@capacitor/core';

const GoogleDrive = registerPlugin('GoogleDrive');

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

const PASTA_BACKUP = 'Central da Tarefa';
const ARQUIVO_BACKUP = 'central-da-tarefa-backup.json';

const MIME_PASTA = 'application/vnd.google-apps.folder';
const MIME_JSON = 'application/json';

// Solicita autorização nativa do Google.
export async function autorizarGoogleDrive() {
  const result = await GoogleDrive.authorize();

  if (!result?.accessToken) {
    throw new Error(
      'Não foi possível obter autorização do Google Drive.'
    );
  }

  return result.accessToken;
}

// Executa uma requisição autenticada ao Google Drive.
async function requisicaoDrive(url, accessToken, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...options.headers
    }
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error(
        'A autorização do Google Drive expirou. Conecte novamente.'
      );
    }

    if (response.status === 403) {
      throw new Error(
        'O Google Drive recusou o acesso. Verifique as permissões da conta.'
      );
    }

    throw new Error(
      result?.error?.message ||
      `Erro no Google Drive: ${response.status}`
    );
  }

  return result;
}

// Procura arquivos pelo nome e pela pasta.
async function procurarArquivo(accessToken, query) {
  const params = new URLSearchParams({
    q: query,
    spaces: 'drive',
    pageSize: '100',
    fields: 'files(id,name,mimeType,modifiedTime)'
  });

  const result = await requisicaoDrive(
    `${DRIVE_API}/files?${params.toString()}`,
    accessToken
  );

  return result.files || [];
}

// Localiza a pasta ou cria uma nova.
async function obterOuCriarPasta(accessToken) {
  const query =
    `name = '${PASTA_BACKUP}' and ` +
    `mimeType = '${MIME_PASTA}' and trashed = false`;

  const pastas = await procurarArquivo(accessToken, query);

  if (pastas.length > 0) {
    return pastas[0].id;
  }

  const pasta = await requisicaoDrive(
    `${DRIVE_API}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: PASTA_BACKUP,
        mimeType: MIME_PASTA
      })
    }
  );

  return pasta.id;
}

// Localiza o arquivo de backup existente, sem criar um arquivo vazio.
async function localizarArquivoBackup(accessToken, pastaId) {
  const query =
    `name = '${ARQUIVO_BACKUP}' and ` +
    `'${pastaId}' in parents and trashed = false`;

  const arquivos = await procurarArquivo(accessToken, query);
  return arquivos[0] || null;
}

// Lê e valida o conteúdo de um arquivo já existente no Drive.
async function lerArquivoJson(accessToken, arquivoId) {
  const response = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(arquivoId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('A autorização do Google Drive expirou.');
    }
    if (response.status === 403) {
      throw new Error('O Google Drive recusou o acesso ao backup existente.');
    }
    throw new Error(`Não foi possível verificar o backup existente: ${response.status}`);
  }

  const conteudo = await response.text();
  try {
    return JSON.parse(conteudo);
  } catch {
    throw new Error(
      'Já existe um arquivo de backup no Google Drive, mas seu conteúdo está inválido. Ele foi preservado e não será sobrescrito.'
    );
  }
}

// Conta registros de dados, sem considerar fotos (que não vão para a nuvem).
function contarRegistrosNuvem(dados) {
  if (!dados || typeof dados !== 'object' || !dados.stores ||
      typeof dados.stores !== 'object' || Array.isArray(dados.stores)) {
    throw new Error('O backup existente no Google Drive não possui uma estrutura reconhecida. Ele foi preservado.');
  }

  const tabelas = [
    'clientes', 'servicos', 'ordens', 'lancamentos', 'orcamentos',
    'agenda', 'materiais', 'movimentosEstoque', 'planilhas',
    'lixeira', 'servicosExecutados'
  ];

  for (const tabela of tabelas) {
    if (!Array.isArray(dados.stores[tabela])) {
      throw new Error(`O backup existente no Google Drive está incompleto (${tabela}). Ele foi preservado.`);
    }
  }

  return tabelas.reduce(
    (total, tabela) => total + dados.stores[tabela].length,
    0
  );
}

// Envia ou atualiza o backup no Google Drive.
export async function salvarBackupGoogleDrive(accessToken, dados) {
  if (!accessToken) {
    throw new Error('Autorização do Google Drive não encontrada.');
  }

  const quantidadeNova = contarRegistrosNuvem(dados);
  const pastaId = await obterOuCriarPasta(accessToken);
  const arquivoExistente = await localizarArquivoBackup(accessToken, pastaId);

  // Antes de atualizar, verifica se o Drive contém dados que seriam perdidos.
  if (arquivoExistente) {
    const backupRemoto = await lerArquivoJson(accessToken, arquivoExistente.id);
    const quantidadeRemota = contarRegistrosNuvem(backupRemoto);

    if (quantidadeNova === 0 && quantidadeRemota > 0) {
      throw new Error(
        'O backup local está vazio, mas o Google Drive contém dados. O envio foi bloqueado para evitar apagar sua cópia online. Restaure primeiro os dados do Google Drive.'
      );
    }
  }

  const arquivo = arquivoExistente || await requisicaoDrive(
    `${DRIVE_API}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: ARQUIVO_BACKUP,
        mimeType: MIME_JSON,
        parents: [pastaId]
      })
    }
  );

  const conteudo = JSON.stringify(dados, null, 2);
  const resultado = await requisicaoDrive(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(arquivo.id)}` +
    '?uploadType=media&fields=id,name,modifiedTime',
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': MIME_JSON },
      body: conteudo
    }
  );

  return {
    fileId: resultado.id,
    fileName: resultado.name,
    modifiedTime: resultado.modifiedTime,
    criado: !arquivoExistente
  };
}


// Baixa o backup existente no Google Drive.
export async function baixarBackupGoogleDrive(accessToken) {
  if (!accessToken) {
    throw new Error('Autorização do Google Drive não encontrada.');
  }

  // Localiza a pasta de backups.
  const queryPasta =
    `name = '${PASTA_BACKUP}' and ` +
    `mimeType = '${MIME_PASTA}' and trashed = false`;

  const pastas = await procurarArquivo(
    accessToken,
    queryPasta
  );

  if (pastas.length === 0) {
    throw new Error('A pasta Central da Tarefa não foi encontrada.');
  }

  const pastaId = pastas[0].id;

  // Localiza o arquivo de backup.
  const queryArquivo =
    `name = '${ARQUIVO_BACKUP}' and ` +
    `'${pastaId}' in parents and trashed = false`;

  const arquivos = await procurarArquivo(
    accessToken,
    queryArquivo
  );

  if (arquivos.length === 0) {
    throw new Error('O arquivo de backup não foi encontrado no Google Drive.');
  }

  const arquivoId = arquivos[0].id;

  return lerArquivoJson(accessToken, arquivoId);
}


