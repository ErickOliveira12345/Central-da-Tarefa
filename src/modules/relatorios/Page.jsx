

import React from 'react';
import { useData } from '../../context/DataContext';
import { Capacitor } from '@capacitor/core';
import { jsPDF } from 'jspdf';
import { salvarPdf } from '../../utils/salvarPdf';

export default function Page() {
  const { lancamentos, ordens } = useData();

  const paid = lancamentos.filter(
    x => x.status === 'Pago'
  );

  const sum = type =>
    paid
      .filter(x => x.tipo === type)
      .reduce(
        (n, x) => n + Number(x.valor || 0),
        0
      );

  const entradas = sum('Entrada');
  const saidas = sum('Saída');
  const resultado = entradas - saidas;

  const moeda = valor =>
    Number(valor).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });

  const handleImprimir = async () => {
    // No computador, mantém a impressão do navegador.
    if (!Capacitor.isNativePlatform()) {
      window.print();
      return;
    }

    try {
      const doc = new jsPDF();

      const largura = doc.internal.pageSize.getWidth();

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(20, 35, 63);
      doc.text('RELATÓRIO FINANCEIRO', 15, 25);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 100, 100);

      doc.text(
        `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
        15,
        34
      );

      doc.setDrawColor(200, 200, 200);
      doc.line(15, 42, largura - 15, 42);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(20, 35, 63);
      doc.text('Resumo financeiro', 15, 55);

      const itens = [
        ['Entradas recebidas:', moeda(entradas)],
        ['Saídas pagas:', moeda(saidas)],
        ['Resultado:', moeda(resultado)],
        ['Ordens cadastradas:', String(ordens.length)]
      ];

      let y = 70;

      itens.forEach(([titulo, valor], index) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(12);
        doc.setTextColor(40, 40, 40);

        doc.text(titulo, 15, y);

        doc.setFont('helvetica', 'bold');
        doc.text(valor, largura - 15, y, {
          align: 'right'
        });

        if (index === 2) {
          doc.setDrawColor(200, 200, 200);
          doc.line(15, y + 7, largura - 15, y + 7);
        }

        y += 16;
      });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);
      doc.text(
        'Central da Tarefa',
        15,
        doc.internal.pageSize.getHeight() - 15
      );

      const data = new Date().toISOString().slice(0, 10);
      const nomeArquivo = `relatorio-financeiro-${data}.pdf`;

      await salvarPdf(doc, nomeArquivo);

    } catch (erro) {
      console.error('Erro ao gerar relatório PDF:', erro);
      alert('Não foi possível gerar o relatório em PDF.');
    }
  };

  return (
    <>
      <header className="page-header">
        <h1>Relatórios</h1>

        <button
          className="primary"
          onClick={handleImprimir}
        >
          Imprimir / Salvar PDF
        </button>
      </header>

      <section className="panel">
        <h2>Resumo financeiro</h2>

        <p>
          Entradas recebidas: {moeda(entradas)}
        </p>

        <p>
          Saídas pagas: {moeda(saidas)}
        </p>

        <p>
          Resultado: {moeda(resultado)}
        </p>

        <p>
          Ordens cadastradas: {ordens.length}
        </p>
      </section>
    </>
  );
}
