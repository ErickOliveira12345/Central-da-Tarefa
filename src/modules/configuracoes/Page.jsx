
import React, { useEffect, useState } from 'react';
import {
  buscarConfiguracoes,
  salvarConfiguracoes
} from '../../services/configuracoes';

const configuracaoInicial = {
  nome: '',
  email: '',
  telefone: '',
  endereco: '',
  logo: ''
};

export default function Page() {
  const [dados, setDados] = useState(configuracaoInicial);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  // Carrega as configurações salvas no aparelho.
  useEffect(() => {
    let ativo = true;

    async function carregar() {
      try {
        const configuracoes = await buscarConfiguracoes();

        if (ativo) {
          setDados({
            ...configuracaoInicial,
            ...configuracoes
          });
        }
      } catch (err) {
        if (ativo) {
          setErro('Não foi possível carregar as configurações.');
        }
      } finally {
        if (ativo) {
          setCarregando(false);
        }
      }
    }

    carregar();

    return () => {
      ativo = false;
    };
  }, []);

  function alterarCampo(campo, valor) {
    setDados(prev => ({
      ...prev,
      [campo]: valor
    }));

    setErro('');
    setSucesso('');
  }

  // Converte a imagem em Data URL para armazenamento local.
  function selecionarLogo(event) {
    const arquivo = event.target.files?.[0];

    event.target.value = '';

    if (!arquivo) return;

    if (!['image/jpeg', 'image/png'].includes(arquivo.type)) {
      setErro('Selecione uma imagem JPG ou PNG.');
      return;
    }

    if (arquivo.size > 2 * 1024 * 1024) {
      setErro('A imagem deve ter no máximo 2 MB.');
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      alterarCampo('logo', reader.result);
    };

    reader.onerror = () => {
      setErro('Não foi possível carregar a imagem.');
    };

    reader.readAsDataURL(arquivo);
  }

  async function handleSalvar(event) {
    event.preventDefault();

    setErro('');
    setSucesso('');
    setSalvando(true);

    try {
      await salvarConfiguracoes(dados);
      setSucesso('Configurações salvas com sucesso!');
    } catch (err) {
      console.error('Erro ao salvar configurações:', err);
      setErro('Não foi possível salvar as configurações.');
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return (
      <>
        <header className="page-header">
          <h1>Configurações</h1>
        </header>

        <section className="panel">
          <p>Carregando configurações...</p>
        </section>
      </>
    );
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Configurações</h1>
          <p>Personalize os dados exibidos nos documentos PDF.</p>
        </div>
      </header>

      {/* PRÉ-VISUALIZAÇÃO DO CABEÇALHO */}
      <section className="panel">
        <h2>Pré-visualização do cabeçalho do PDF</h2>

        <div
          style={{
            background: '#ffffff',
            color: '#14233F',
            border: '1px solid #d5dce8',
            borderRadius: 8,
            padding: 20,
            marginTop: 16
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 16,
              minHeight: 85
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
                <h2
                    style={{
                    color: '#14233F',
                    fontSize: 18,
                    margin: '0 0 8px',
                    overflowWrap: 'anywhere'
                    }}
                >
                    {dados.nome || 'Nome do profissional ou empresa'}
                </h2>

                {dados.telefone && (
                    <p style={{ margin: '4px 0', fontSize: 12, color: '#5A6473' }}>
                    Telefone: {dados.telefone}
                    </p>
                )}

                {dados.email && (
                    <p style={{ margin: '4px 0', fontSize: 12, color: '#5A6473', overflowWrap: 'anywhere' }}>
                    E-mail: {dados.email}
                    </p>
                )}

                {dados.endereco && (
                    <p style={{ margin: '4px 0', fontSize: 12, color: '#5A6473', overflowWrap: 'anywhere' }}>
                    Endereço: {dados.endereco}
                    </p>
                )}

                {!dados.telefone && !dados.email && !dados.endereco && (
                    <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>
                    Telefone, e-mail e endereço aparecerão aqui.
                    </p>
                )}
            </div>

            <div
              style={{
                width: 115,
                height: 65,
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              {dados.logo ? (
                <img
                  src={dados.logo}
                  alt="Logotipo"
                  style={{
                    maxWidth: '100%',
                    maxHeight: '100%',
                    objectFit: 'contain'
                  }}
                />
              ) : (
                <span
                  style={{
                    color: '#94A3B8',
                    fontSize: 12,
                    textAlign: 'center'
                  }}
                >
                  Sua logo aparecerá aqui
                </span>
              )}
            </div>
          </div>
        </div>

        <p style={{ fontSize: 12, color: '#64748b', marginTop: 10 }}>
          A visualização acompanha automaticamente as alterações dos campos.
        </p>
      </section>

      {/* FORMULÁRIO */}
      <section className="panel">
        <h2>Dados do profissional / empresa</h2>

        <form className="entry-form" onSubmit={handleSalvar}>
          <div style={{ width: '100%', maxWidth: 480 }}>
            <label>
              Nome completo ou razão social
              <input
                type="text"
                value={dados.nome}
                maxLength={100}
                placeholder="Digite seu nome ou empresa"
                onChange={e => alterarCampo('nome', e.target.value)}
              />
            </label>
          </div>

          <div style={{ width: '100%', maxWidth: 350 }}>
            <label>
              E-mail
              <input
                type="email"
                value={dados.email}
                maxLength={120}
                placeholder="seuemail@exemplo.com"
                onChange={e => alterarCampo('email', e.target.value)}
              />
            </label>
          </div>

          <div style={{ width: '100%', maxWidth: 250 }}>
            <label>
              Telefone
              <input
                type="tel"
                value={dados.telefone}
                maxLength={30}
                placeholder="(00) 00000-0000"
                onChange={e => alterarCampo('telefone', e.target.value)}
              />
            </label>
          </div>

          <div style={{ width: '100%', maxWidth: 480 }}>
            <label>
              Endereço
              <input
                type="text"
                value={dados.endereco}
                maxLength={200}
                placeholder="Rua, número, bairro, cidade"
                onChange={e => alterarCampo('endereco', e.target.value)}
              />
            </label>
          </div>

          <div style={{ width: '100%' }}>
            <label>
              Logotipo (JPG ou PNG, máximo 2 MB)
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={selecionarLogo}
              />
            </label>

            {dados.logo && (
              <button
                type="button"
                onClick={() => alterarCampo('logo', '')}
                style={{ marginTop: 8 }}
              >
                Remover logotipo
              </button>
            )}
          </div>

          {erro && (
            <p role="alert" className="error">
              {erro}
            </p>
          )}

          {sucesso && (
            <p style={{ color: '#15803d' }} role="status">
              {sucesso}
            </p>
          )}

          <div className="actions">
            <button
              className="primary"
              type="submit"
              disabled={salvando}
            >
              {salvando ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
