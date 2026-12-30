
const NAME = 'central-da-tarefa';
const VERSION = 6;

export const STORES = [
  'clientes',
  'servicos',
  'ordens',
  'lancamentos',
  'orcamentos',
  'agenda',
  'materiais',
  'movimentosEstoque',
  'planilhas',
  'lixeira',
  'servicosExecutados',
  'fotosServicosExecutados',
  'configuracoes'
];

// Avisa o aplicativo quando os dados locais são alterados.
function notificarAlteracao(store) {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(
    new CustomEvent('central-da-tarefa:dados-alterados', {
      detail: {
        store,
        atualizadoEm: Date.now()
      }
    })
  );
}

// Abre o banco e cria apenas as tabelas que ainda não existem.
export function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);

    req.onupgradeneeded = () => {
      const database = req.result;

      for (const name of STORES) {
        if (!database.objectStoreNames.contains(name)) {
          const store = database.createObjectStore(name, {
            keyPath: 'id'
          });

          if (name === 'fotosServicosExecutados') {
            store.createIndex(
              'servicoExecutadoId',
              'servicoExecutadoId',
              { unique: false }
            );
          }
        }
      }

      // Garante o índice caso a tabela já exista.
      if (database.objectStoreNames.contains('fotosServicosExecutados')) {
        const store = req.transaction.objectStore(
          'fotosServicosExecutados'
        );

        if (!store.indexNames.contains('servicoExecutadoId')) {
          store.createIndex(
            'servicoExecutadoId',
            'servicoExecutadoId',
            { unique: false }
          );
        }
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Busca todos os registros de uma tabela.
export async function all(store) {
  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);

    tx.oncomplete = () => database.close();
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}

// Salva ou atualiza um registro.
export async function save(store, item) {
  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, 'readwrite');

    tx.objectStore(store).put(item);

    tx.oncomplete = () => {
      database.close();
      notificarAlteracao(store);
      resolve();
    };

    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      database.close();
      reject(tx.error || new Error('Operação cancelada.'));
    };
  });
}

// Remove um registro pelo ID.
export async function remove(store, id) {
  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(store, 'readwrite');

    tx.objectStore(store).delete(id);

    tx.oncomplete = () => {
      database.close();
      notificarAlteracao(store);
      resolve();
    };

    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      database.close();
      reject(tx.error || new Error('Operação cancelada.'));
    };
  });
}

// Busca somente as fotos vinculadas a um serviço executado.
export async function photosByServiceId(serviceId) {
  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(
      'fotosServicosExecutados',
      'readonly'
    );

    const index = tx
      .objectStore('fotosServicosExecutados')
      .index('servicoExecutadoId');

    const req = index.getAll(serviceId);

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);

    tx.oncomplete = () => database.close();
    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };
  });
}

// Remove todas as fotos vinculadas a um serviço executado.
export async function deletePhotosByServiceId(serviceId) {
  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(
      'fotosServicosExecutados',
      'readwrite'
    );

    const store = tx.objectStore('fotosServicosExecutados');
    const index = store.index('servicoExecutadoId');
    const req = index.getAllKeys(serviceId);

    req.onsuccess = () => {
      for (const id of req.result) {
        store.delete(id);
      }
    };

    req.onerror = () => {
      database.close();
      reject(req.error);
    };

    tx.oncomplete = () => {
      database.close();
      notificarAlteracao('fotosServicosExecutados');
      resolve();
    };

    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      database.close();
      reject(tx.error || new Error('Remoção cancelada.'));
    };
  });
}

// Converte uma imagem Blob para Data URL para permitir o backup JSON.
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    if (!(blob instanceof Blob)) {
      resolve(null);
      return;
    }

    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);

    reader.readAsDataURL(blob);
  });
}

// Converte a Data URL do backup novamente para Blob.
function dataURLToBlob(dataURL) {
  const [metadata, content] = dataURL.split(',');

  if (!metadata || !content) {
    throw new Error('Imagem inválida no arquivo de backup.');
  }

  const mime = metadata.match(/data:(.*?);base64/)?.[1]
    || 'application/octet-stream';

  const binary = atob(content);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return new Blob([bytes], { type: mime });
}

// Exporta todas as tabelas, incluindo as fotos.

export async function exportBackup(options = {}) {
  const { incluirFotos = true } = options;

  const data = {
    version: VERSION,
    exportadoEm: new Date().toISOString(),
    stores: {}
  };

  for (const store of STORES) {
    // Permite excluir as fotos do backup online.
    if (!incluirFotos && store === 'fotosServicosExecutados') {
      continue;
    }

    const records = await all(store);

    if (store === 'fotosServicosExecutados') {
      data.stores[store] = await Promise.all(
        records.map(async photo => ({
          ...photo,
          blobData: await blobToDataURL(photo.blob),
          blob: undefined
        }))
      );
    } else {
      data.stores[store] = records;
    }
  }

  return data;
}


// Importa backups antigos e novos.
export async function importBackup(data, options = {}) {
  let incoming;

  // Compatibilidade com o formato antigo da versão HTML.
  if (data?.app === 'central-da-tarefa' && data?.dados) {
    incoming = {
      ...data.dados,
      lancamentos: (data.dados.financeiro || []).map(item => ({
        ...item,
        origemLegacy: true
      }))
    };
  } else if (
    data?.stores &&
    typeof data.stores === 'object'
  ) {
    incoming = data.stores;
  } else {
    throw new Error('Formato de backup desconhecido.');
  }

  // As tabelas essenciais precisam existir como arrays.
  if (
    !['clientes', 'servicos', 'ordens', 'lancamentos']
      .every(store => Array.isArray(incoming[store]))
  ) {
    throw new Error('Backup incompleto ou inválido: faltam tabelas essenciais.');
  }

  // Backups do Google Drive precisam conter todas as tabelas de dados
  // previstas no formato atual (a tabela de fotos é intencionalmente omitida).
  if (options.exigirTodasTabelas === true) {
    const tabelasObrigatorias = STORES.filter(
      store =>
        store !== 'fotosServicosExecutados' &&
        store !== 'configuracoes'
    );

    if (!tabelasObrigatorias.every(store => Array.isArray(incoming[store]))) {
      throw new Error('O backup do Google Drive está incompleto: faltam tabelas de dados.');
    }
  }

  // Se uma tabela conhecida estiver presente, ela também precisa ser um array.
  for (const store of STORES) {
    if (
      Object.prototype.hasOwnProperty.call(incoming, store) &&
      !Array.isArray(incoming[store])
    ) {
      throw new Error(`Backup inválido: a tabela ${store} não contém uma lista de registros.`);
    }
  }

  // Tabelas ausentes em backups antigos começam vazias.
  const valid = Object.fromEntries(
    STORES.map(store => [
      store,
      Array.isArray(incoming[store])
        ? incoming[store]
        : []
    ])
  );

  // Preserva as configurações locais quando o backup
  // foi criado antes da inclusão dessa tabela.
  if (!Array.isArray(incoming.configuracoes)) {
    valid.configuracoes = await all('configuracoes');
  }

  // Impede que um backup remoto vazio apague dados locais existentes.
  // A proteção é aplicada somente quando solicitada (restauração do Drive),
  // permitindo importar intencionalmente um JSON local vazio.
  if (options.protegerContraBackupVazio === true) {
    const storesDeDados = STORES.filter(
      store => store !== 'fotosServicosExecutados'
    );
    const quantidadeRecebida = storesDeDados.reduce(
      (total, store) => total + valid[store].length,
      0
    );

    if (quantidadeRecebida === 0) {
      const atuais = await Promise.all(
        storesDeDados.map(store => all(store))
      );
      const quantidadeAtual = atuais.reduce(
        (total, registros) => total + registros.length,
        0
      );

      if (quantidadeAtual > 0) {
        throw new Error(
          'O backup do Google Drive está vazio. A restauração foi cancelada para proteger os dados que já existem neste aparelho.'
        );
      }
    }
  }

  // Reconstrói os Blobs das fotos.
  valid.fotosServicosExecutados = valid.fotosServicosExecutados.map(
    photo => {
      const restored = { ...photo };

      if (
        typeof restored.blobData === 'string' &&
        restored.blobData.startsWith('data:')
      ) {
        restored.blob = dataURLToBlob(restored.blobData);
      }

      delete restored.blobData;

      return restored;
    }
  );

  // Confere os IDs antes de substituir os dados atuais.
  for (const store of STORES) {
    for (const row of valid[store]) {
      if (!row || typeof row.id !== 'string') {
        throw new Error(
          `Registro inválido encontrado na tabela ${store}.`
        );
      }
    }
  }

  const database = await openDB();

  return new Promise((resolve, reject) => {
    const tx = database.transaction(STORES, 'readwrite');

    for (const store of STORES) {
      // Preserva as fotos locais ao restaurar do Google Drive.
      if (
        options.preservarFotos === true &&
        store === 'fotosServicosExecutados'
      ) {
        continue;
      }

      const objectStore = tx.objectStore(store);

      objectStore.clear();

      for (const row of valid[store]) {
        objectStore.put(row);
      }
    }

    tx.oncomplete = () => {
      database.close();
      if (options.notificar !== false) {
        notificarAlteracao('todos');
      }
      resolve();
    };

    tx.onerror = () => {
      database.close();
      reject(tx.error);
    };

    tx.onabort = () => {
      database.close();
      reject(tx.error || new Error('Importação cancelada.'));
    };
  });
}
