// A conta impressa com serviço e cover: as linhas saem e o TOTAL fecha.
import { gerarComandaHTML, gerarComprovanteHTML } from "./print";

const itens = [{ nome: "Picanha", qtd: 1, preco: 100 }];
const extras = [
  { nome: "Serviço (10%)", valor: 10 },
  { nome: "Cover (2 x R$ 5,00)", valor: 10 },
];
const texto = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("a comanda mostra as duas linhas e soma no TOTAL", () => {
  const t = texto(gerarComandaHTML({ mesa: 3, itens, total: 100, extrasConta: extras }));
  expect(t).toContain("Serviço (10%) R$ 10,00");
  expect(t).toContain("Cover (2 x R$ 5,00) R$ 10,00");
  expect(t).toContain("TOTAL R$ 120,00");
});

test("com desconto, o serviço entra depois dele", () => {
  // 100 de itens, 20 de desconto, serviço de 8 sobre os 80 que sobraram.
  const t = texto(gerarComandaHTML({ mesa: 3, itens, total: 100, desconto: 20, extrasConta: [{ nome: "Serviço (10%)", valor: 8 }] }));
  expect(t).toContain("Subtotal R$ 100,00");
  expect(t).toContain("Desconto - R$ 20,00");
  expect(t).toContain("TOTAL R$ 88,00");
});

test("sem taxa nenhuma, o TOTAL não muda", () => {
  expect(texto(gerarComandaHTML({ mesa: 3, itens, total: 100 }))).toContain("TOTAL R$ 100,00");
  expect(texto(gerarComandaHTML({ mesa: 3, itens, total: 100, extrasConta: [] }))).toContain("TOTAL R$ 100,00");
});

test("linha de valor zero não é impressa", () => {
  const t = texto(gerarComandaHTML({ mesa: 3, itens, total: 100, extrasConta: [{ nome: "Cover (0 x R$ 5,00)", valor: 0 }] }));
  expect(t).not.toContain("Cover");
  expect(t).toContain("TOTAL R$ 100,00");
});

test("o comprovante soma serviço, cover e a taxa do cartão", () => {
  const t = texto(
    gerarComprovanteHTML({ mesa: 3, itens, total: 100, formaPagamento: "Débito", taxaCartao: 2, taxaPct: 2, extrasConta: extras })
  );
  expect(t).toContain("Serviço (10%) R$ 10,00");
  expect(t).toContain("TOTAL R$ 122,00");
});
