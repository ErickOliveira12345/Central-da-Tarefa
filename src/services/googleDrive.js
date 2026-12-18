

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

// Localiza o backup existente ou cria o arquivo.
async function obterOuCriarArquivo(accessToken, pastaId) {
  const query =
    `name = '${ARQUIVO_BACKUP}' and ` +
    `'${pastaId}' in parents and trashed = false`;

  const arquivos = await procurarArquivo(accessToken, query);

  if (arquivos.length > 0) {
    return {
      id: arquivos[0].id,
      criado: false
    };
  }

  const arquivo = await requisicaoDrive(
    `${DRIVE_API}/files?fields=id,name`,
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        name: ARQUIVO_BACKUP,
        mimeType: MIME_JSON,
        parents: [pastaId]
      })
    }
  );

  return {
    id: arquivo.id,
    criado: true
  };
}

// Envia ou atualiza o backup no Google Drive.
export async function salvarBackupGoogleDrive(accessToken, dados) {
  if (!accessToken) {
    throw new Error('Autorização do Google Drive não encontrada.');
  }

  const pastaId = await obterOuCriarPasta(accessToken);

  const arquivo = await obterOuCriarArquivo(
    accessToken,
    pastaId
  );

  const conteudo = JSON.stringify(dados, null, 2);

  const resultado = await requisicaoDrive(
    `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(arquivo.id)}` +
    '?uploadType=media&fields=id,name,modifiedTime',
    accessToken,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': MIME_JSON
      },
      body: conteudo
    }
  );

  return {
    fileId: resultado.id,
    fileName: resultado.name,
    modifiedTime: resultado.modifiedTime,
    criado: arquivo.criado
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

  // Baixa o conteúdo do arquivo.
  const response = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(arquivoId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  );

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error('A autorização do Google Drive expirou.');
    }

    if (response.status === 403) {
      throw new Error('O Google Drive recusou o download do backup.');
    }

    throw new Error(
      `Erro ao baixar o backup: ${response.status}`
    );
  }

  const conteudo = await response.text();

  // Converte o conteúdo para JSON.
  try {
    return JSON.parse(conteudo);
  } catch {
    throw new Error('O arquivo de backup está inválido ou corrompido.');
  }
}


