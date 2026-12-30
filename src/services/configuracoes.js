
import { all, save } from '../db/indexedDB';

const configuracaoInicial = {
  id: 'principal',
  nome: '',
  email: '',
  telefone: '',
  endereco: '',
  logo: ''
};

// Busca as configurações salvas no aparelho.
export async function buscarConfiguracoes() {
  const registros = await all('configuracoes');

  return registros.find(item => item.id === 'principal')
    || { ...configuracaoInicial };
}

// Salva ou atualiza as configurações.
export async function salvarConfiguracoes(dados) {
  const configuracoes = {
    ...configuracaoInicial,
    ...dados,
    id: 'principal'
  };

  await save('configuracoes', configuracoes);

  return configuracoes;
}
