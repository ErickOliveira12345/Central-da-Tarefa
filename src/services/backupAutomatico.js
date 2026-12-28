
import { exportBackup } from '../db/indexedDB';

import {
  autorizarGoogleDrive,
  salvarBackupGoogleDrive
} from './googleDrive';

const EVENTO_DADOS =
  'central-da-tarefa:dados-alterados';

const EVENTO_STATUS =
  'central-da-tarefa:backup-status';

const CHAVE_ATIVO =
  'central-da-tarefa:backup-automatico-ativo';

const CHAVE_PENDENTE =
  'central-da-tarefa:backup-automatico-pendente';

const CHAVE_ULTIMO_BACKUP =
  'central-da-tarefa:ultimo-backup';

const TEMPO_ESPERA = 5000;

const MAX_TENTATIVAS = 3;

const INTERVALOS_TENTATIVAS = [
  15000,
  30000,
  60000
];

let tentativasFalha = 0;

let timer = null;
let executando = false;
let revisao = 0;
let listenersAtivos = false;
let backupPausado = false;

// Consulta uma preferência armazenada localmente.
function lerPreferencia(chave) {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

// Atualiza uma preferência local.
function salvarPreferencia(chave, valor) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    // O backup continua funcionando mesmo sem persistência.
  }
}

// Informa à interface o estado atual do backup.
function informarStatus(status, erro = '') {
  if (typeof window === 'undefined') return;

  const ultimoBackup = lerPreferencia(CHAVE_ULTIMO_BACKUP);

  window.dispatchEvent(
    new CustomEvent(EVENTO_STATUS, {
      detail: {
        status,
        ultimoBackup,
        erro
      }
    })
  );
}

// Marca que existem alterações aguardando backup.
function marcarPendente() {
  salvarPreferencia(CHAVE_PENDENTE, 'true');
  revisao++;
  tentativasFalha = 0;
}

// Agenda o envio agrupando alterações.
function agendarBackup() {
  if (
    backupPausado ||
    !listenersAtivos ||
    lerPreferencia(CHAVE_ATIVO) !== 'true'
  ) {
    return;
  }

  if (timer) {
    clearTimeout(timer);
  }

  informarStatus('pendente');

  timer = setTimeout(() => {
    timer = null;
    executarBackup();
  }, TEMPO_ESPERA);
}

// Executa o envio ao Google Drive.
async function executarBackup() {
  if (
    backupPausado ||
    executando ||
    lerPreferencia(CHAVE_ATIVO) !== 'true' ||
    lerPreferencia(CHAVE_PENDENTE) !== 'true'
  ) {
    return;
  }

  if (!navigator.onLine) {
    informarStatus('sem-internet');
    return;
  }

  executando = true;

  const revisaoAtual = revisao;
  let falhou = false;

  try {
    informarStatus('enviando');

    const accessToken = await autorizarGoogleDrive();

    if (backupPausado) return;

    const dados = await exportBackup({
      incluirFotos: false
    });

    if (backupPausado) return;

    await salvarBackupGoogleDrive(
      accessToken,
      dados
    );

    const dataBackup = new Date().toISOString();

    salvarPreferencia(
      CHAVE_ULTIMO_BACKUP,
      dataBackup
    );

    // Só limpa a pendência se não houve novas alterações
    // durante o envio.
    if (revisaoAtual === revisao) {
      salvarPreferencia(CHAVE_PENDENTE, 'false');
      informarStatus('sincronizado');
    } else {
      informarStatus('pendente');
    }

  } catch (error) {
    falhou = true;
    tentativasFalha++;

    informarStatus('erro', error.message);

  } finally {
    executando = false;

    if (
      backupPausado ||
      lerPreferencia(CHAVE_ATIVO) !== 'true' ||
      lerPreferencia(CHAVE_PENDENTE) !== 'true'
    ) {
      return;
    }

    // Se houve alterações durante o envio,
    // agenda uma nova cópia imediatamente.
    if (revisao !== revisaoAtual) {
      tentativasFalha = 0;
      agendarBackup();
      return;
    }

    // Agenda uma nova tentativa após uma falha.
    if (falhou && tentativasFalha <= MAX_TENTATIVAS) {
      const intervalo =
        INTERVALOS_TENTATIVAS[tentativasFalha - 1];

      timer = setTimeout(() => {
        timer = null;
        executarBackup();
      }, intervalo);

      return;
    }

    // Se o envio foi concluído, zera as tentativas.
    if (!falhou) {
      tentativasFalha = 0;
    }
  }
}

// Detecta alterações no IndexedDB.
function aoAlterarDados() {
  if (lerPreferencia(CHAVE_ATIVO) !== 'true') {
    return;
  }

  marcarPendente();
  agendarBackup();
}

// Detecta o retorno da conexão.
function aoVoltarInternet() {
  if (
    lerPreferencia(CHAVE_PENDENTE) === 'true'
  ) {
    tentativasFalha = 0;

    informarStatus('pendente');
    agendarBackup();
  }
}

// Verifica se o aplicativo voltou a ficar visível.
function aoVoltarAplicativo() {
  if (
    document.visibilityState === 'visible' &&
    lerPreferencia(CHAVE_PENDENTE) === 'true'
  ) {
    tentativasFalha = 0;
    agendarBackup();
  }
}

// Ativa o serviço e registra os observadores.
export function iniciarBackupAutomatico() {
  if (typeof window === 'undefined') {
    return () => {};
  }

  if (listenersAtivos) {
    return pararBackupAutomatico;
  }

  listenersAtivos = true;

  window.addEventListener(
    EVENTO_DADOS,
    aoAlterarDados
  );

  window.addEventListener(
    'online',
    aoVoltarInternet
  );

  document.addEventListener(
    'visibilitychange',
    aoVoltarAplicativo
  );

  if (lerPreferencia(CHAVE_ATIVO) === 'true') {
    if (lerPreferencia(CHAVE_PENDENTE) === 'true') {
      agendarBackup();
    } else {
      informarStatus('sincronizado');
    }
  } else {
    informarStatus('desativado');
  }

  return pararBackupAutomatico;
}

// Permite habilitar o backup automático.
export function ativarBackupAutomatico() {
  salvarPreferencia(CHAVE_ATIVO, 'true');

  marcarPendente();

  informarStatus('pendente');

  agendarBackup();
}

// Permite desabilitar o backup automático.
export function desativarBackupAutomatico() {
  salvarPreferencia(CHAVE_ATIVO, 'false');

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  informarStatus('desativado');
}

// Permite consultar o último backup realizado.
export function obterUltimoBackup() {
  return lerPreferencia(CHAVE_ULTIMO_BACKUP);
}

// Pausa temporariamente os envios durante uma restauração.
export async function pausarBackupAutomatico() {
  backupPausado = true;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  // Aguarda um envio que já esteja em andamento.
  while (executando) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
}

// Retoma o serviço após a restauração.
export function retomarBackupAutomatico(options = {}) {
  backupPausado = false;

  if (
    options.agendar !== false &&
    lerPreferencia(CHAVE_ATIVO) === 'true' &&
    lerPreferencia(CHAVE_PENDENTE) === 'true'
  ) {
    agendarBackup();
  }
}

// Registra que o aparelho acabou de receber a cópia que está no Drive.
export function registrarRestauracaoConcluida(dataBackup) {
  salvarPreferencia(CHAVE_PENDENTE, 'false');
  revisao++;
  tentativasFalha = 0;

  if (dataBackup && !Number.isNaN(Date.parse(dataBackup))) {
    salvarPreferencia(CHAVE_ULTIMO_BACKUP, dataBackup);
  }

  informarStatus(
    lerPreferencia(CHAVE_ATIVO) === 'true'
      ? 'sincronizado'
      : 'desativado'
  );
}

// Remove os observadores do serviço.
export function pararBackupAutomatico() {
  if (typeof window === 'undefined') return;

  if (timer) {
    clearTimeout(timer);
    timer = null;
  }

  window.removeEventListener(
    EVENTO_DADOS,
    aoAlterarDados
  );

  window.removeEventListener(
    'online',
    aoVoltarInternet
  );

  document.removeEventListener(
    'visibilitychange',
    aoVoltarAplicativo
  );

  listenersAtivos = false;
}
