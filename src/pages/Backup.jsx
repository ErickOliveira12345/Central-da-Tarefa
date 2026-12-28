
import React, { useEffect, useState } from 'react';

import {
  exportBackup,
  importBackup
} from '../db/indexedDB';

import { useData } from '../context/DataContext';
import { Capacitor } from '@capacitor/core';

import {
  autorizarGoogleDrive,
  salvarBackupGoogleDrive,
  baixarBackupGoogleDrive
} from '../services/googleDrive';

import {
  ativarBackupAutomatico,
  desativarBackupAutomatico,
  pausarBackupAutomatico,
  retomarBackupAutomatico,
  registrarRestauracaoConcluida
} from '../services/backupAutomatico';

const CHAVE_ATIVO =
  'central-da-tarefa:backup-automatico-ativo';

const CHAVE_ULTIMO_BACKUP =
  'central-da-tarefa:ultimo-backup';

export default function Backup() {
  const [message, setMessage] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [restaurandoDrive, setRestaurandoDrive] = useState(false);

  const [automaticoAtivo, setAutomaticoAtivo] = useState(
    () => localStorage.getItem(CHAVE_ATIVO) === 'true'
  );

  const [status, setStatus] = useState(() => {
    const ativo = localStorage.getItem(CHAVE_ATIVO) === 'true';

    const pendente =
      localStorage.getItem(
        'central-da-tarefa:backup-automatico-pendente'
      ) === 'true';

    if (!ativo) return 'desativado';

    return pendente ? 'pendente' : 'sincronizado';
  });

  const [ultimoBackup, setUltimoBackup] = useState(
    () => localStorage.getItem(CHAVE_ULTIMO_BACKUP)
  );

  const { refresh } = useData();

  // Acompanha as atualizações do serviço de backup.
  useEffect(() => {
    function atualizarStatus(event) {
      const dados = event.detail;

      setStatus(dados.status);
      setUltimoBackup(dados.ultimoBackup);
    }

    window.addEventListener(
      'central-da-tarefa:backup-status',
      atualizarStatus
    );

    return () => {
      window.removeEventListener(
        'central-da-tarefa:backup-status',
        atualizarStatus
      );
    };
  }, []);

  // Ativa ou desativa o backup automático.
  function alterarBackupAutomatico() {
    if (!Capacitor.isNativePlatform()) {
      setMessage(
        'O backup automático está disponível no aplicativo Android.'
      );
      return;
    }

    if (automaticoAtivo) {
      desativarBackupAutomatico();
      setAutomaticoAtivo(false);
      setStatus('desativado');

      setMessage('Backup automático desativado.');
    } else {
      ativarBackupAutomatico();
      setAutomaticoAtivo(true);
      setStatus('pendente');

      setMessage(
        'Backup automático ativado. A primeira cópia será enviada em instantes.'
      );
    }
  }

  // Faz backup manual no Google Drive.
  async function connectGoogleDrive() {
    if (!Capacitor.isNativePlatform()) {
      setMessage(
        'O backup no Google Drive está disponível no aplicativo Android.'
      );
      return;
    }

    try {
      setAuthLoading(true);
      setMessage('Conectando ao Google Drive...');

      const accessToken = await autorizarGoogleDrive();

      setMessage('Preparando os dados para o backup...');

      const dados = await exportBackup({
        incluirFotos: false
      });

      setMessage('Enviando backup para o Google Drive...');

      const resultado = await salvarBackupGoogleDrive(
        accessToken,
        dados
      );

      const dataBackup = new Date().toISOString();

      localStorage.setItem(
        CHAVE_ULTIMO_BACKUP,
        dataBackup
      );

      setUltimoBackup(dataBackup);

      setMessage(
        resultado.criado
          ? 'Backup criado com sucesso no Google Drive!'
          : 'Backup atualizado com sucesso no Google Drive!'
      );

      if (!automaticoAtivo) {
        setStatus('sincronizado');
      }

    } catch (error) {
      setMessage(
        'Não foi possível realizar o backup: ' + error.message
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // Restaura os dados diretamente do Google Drive.
  async function restaurarGoogleDrive() {
    if (!Capacitor.isNativePlatform()) {
      setMessage(
        'A restauração do Google Drive está disponível no aplicativo Android.'
      );
      return;
    }

    const confirmar = window.confirm(
      'Atenção! A restauração substituirá os dados atuais deste aparelho pelos dados encontrados no Google Drive. As fotos armazenadas localmente serão preservadas. Deseja continuar?'
    );

    if (!confirmar) return;

    let backupPausadoComSucesso = false;
    let restauracaoConcluida = false;

    try {
      setRestaurandoDrive(true);
      setMessage('Pausando o backup automático para proteger os dados...');

      await pausarBackupAutomatico();
      backupPausadoComSucesso = true;

      setMessage('Conectando ao Google Drive...');
      const accessToken = await autorizarGoogleDrive();

      setMessage('Baixando backup do Google Drive...');
      const dados = await baixarBackupGoogleDrive(accessToken);

      if (
        !dados ||
        typeof dados !== 'object' ||
        Array.isArray(dados) ||
        !dados.stores ||
        typeof dados.stores !== 'object' ||
        Array.isArray(dados.stores)
      ) {
        throw new Error('O conteúdo do backup não possui uma estrutura válida.');
      }

      setMessage('Validando e restaurando os dados no aparelho...');
      await importBackup(dados, {
        notificar: false,
        preservarFotos: true,
        protegerContraBackupVazio: true,
        exigirTodasTabelas: true
      });

      await refresh();
      const dataBackupValida =
        dados.exportadoEm && !Number.isNaN(Date.parse(dados.exportadoEm))
          ? dados.exportadoEm
          : localStorage.getItem(CHAVE_ULTIMO_BACKUP);

      registrarRestauracaoConcluida(dataBackupValida);
      restauracaoConcluida = true;
      setUltimoBackup(dataBackupValida);
      setStatus(automaticoAtivo ? 'sincronizado' : 'desativado');
      setMessage(
        'Dados restaurados com sucesso do Google Drive! As fotos locais foram preservadas.'
      );

    } catch (error) {
      setMessage(
        'Não foi possível restaurar o backup: ' + error.message
      );
    } finally {
      if (backupPausadoComSucesso) {
        // Em caso de falha, não dispara imediatamente um envio pendente.
        // O usuário pode corrigir a situação antes de uma nova sincronização.
        retomarBackupAutomatico({ agendar: restauracaoConcluida });
      }
      setRestaurandoDrive(false);
    }
  }

  // Exporta os dados para um arquivo JSON.
  async function download() {
    try {
      const json = JSON.stringify(
        await exportBackup(),
        null,
        2
      );

      const url = URL.createObjectURL(
        new Blob(
          [json],
          { type: 'application/json' }
        )
      );

      const a = document.createElement('a');
      a.href = url;

      a.download =
        'central-da-tarefa-backup-'
        new Date().toISOString().slice(0, 10) +
        '.json';

      a.click();

      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setMessage(
        'Backup gerado. Guarde o arquivo em local seguro.'
      );
    } catch (error) {
      setMessage(error.message);
    }
  }

  // Restaura os dados de um arquivo JSON.
  async function restore(e) {
    const file = e.target.files?.[0];

    if (!file) return;

    if (
      !window.confirm(
        'Restaurar substitui TODOS os dados atuais. Deseja continuar?'
      )
    ) {
      e.target.value = '';
      return;
    }

    try {
      const json = JSON.parse(await file.text());

      await importBackup(json, {
        notificar: false
      });

      await refresh();

      setMessage('Backup restaurado.');
    } catch (error) {
      setMessage('Erro: ' + error.message);
    }

    e.target.value = '';
  }

  // Formata a data do último backup.
  function formatarData(data) {
    if (!data) return 'Nenhum backup realizado';

    return new Date(data).toLocaleString('pt-BR');
  }

  // Descrição do estado atual.
  function descricaoStatus() {
    switch (status) {
      case 'pendente':
        return 'Backup aguardando envio';

      case 'enviando':
        return 'Enviando dados para o Google Drive...';

      case 'sincronizado':
        return 'Dados sincronizados';

      case 'sem-internet':
        return 'Sem internet. Backup aguardando conexão';

      case 'erro':
        return 'Erro no backup automático';

      default:
        return 'Backup automático desativado';
    }
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Backup</h1>
          <p>
            Proteja os dados armazenados neste dispositivo
          </p>
        </div>
      </header>

      {/* Backup online */}
      <section className="panel">
        <h2>Backup online</h2>

        <p>
          Mantenha uma cópia dos seus dados no seu Google Drive.
        </p>

        <button
          className="primary"
          onClick={connectGoogleDrive}
          disabled={authLoading || restaurandoDrive}
        >
          {authLoading
            ? 'Realizando backup...'
            : 'Fazer backup agora'}
        </button>

        <hr />

        <h3>Backup automático</h3>

        <p>
          Quando ativado, o aplicativo envia automaticamente
          as alterações dos seus cadastros para o Google Drive.
        </p>

        <button
          className="primary"
          onClick={alterarBackupAutomatico}
          disabled={authLoading || restaurandoDrive}
        >
          {automaticoAtivo
            ? 'Desativar backup automático'
            : 'Ativar backup automático'}
        </button>

        <p role="status">
          <strong>Situação:</strong> {descricaoStatus()}
        </p>

        <p>
          <strong>Último backup:</strong>{' '}
          {formatarData(ultimoBackup)}
        </p>
      </section>

      {/* Restauração pelo Google Drive */}
      <section className="panel">
        <h2>Restaurar do Google Drive</h2>

        <p>
          Recupere seus cadastros usando a cópia armazenada
          na sua conta Google.
        </p>

        <button
          className="primary"
          onClick={restaurarGoogleDrive}
          disabled={restaurandoDrive || authLoading}
        >
          {restaurandoDrive
            ? 'Restaurando dados...'
            : 'Restaurar backup do Google Drive'}
        </button>

        <p>
          Atenção: essa operação substitui todos os dados
          atuais deste aparelho.
        </p>
      </section>

      {/* Exportação manual */}
      <section className="panel">
        <h2>Exportar dados</h2>

        <p>
          Salve uma cópia JSON fora do aplicativo.
        </p>

        <button
          className="primary"
          onClick={download}
        >
          Baixar backup
        </button>
      </section>

      {/* Restauração manual */}
      <section className="panel">
        <h2>Restaurar dados</h2>

        <p>
          Atenção: a restauração substitui todos os cadastros atuais.
        </p>

        <input
          aria-label="Selecionar arquivo de backup"
          type="file"
          accept=".json,application/json"
          onChange={restore}
        />
      </section>

      {message && (
        <p role="status">
          {message}
        </p>
      )}
    </>
  );
}
