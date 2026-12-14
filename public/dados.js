/*
  DADOS DO JOGO "Monte sua camisa" — camisa cáqui do uniforme de gala, sem faixa.
  ------------------------------------------------------------------------
  O motor (jogo.js) só lê este arquivo. Para corrigir uma regra, mexa aqui.

  Fonte: quadro "Posição dos itens permitidos no uniforme" (Desbravadores,
  feminino e masculino, 10 a 15 anos), enviado pelo líder do clube.
  O jogo usa o desenho de cima (camisa sem faixa) e as duas mangas.
  A insígnia de excelência só aparece no desenho de baixo (com faixa), mas fica
  na camisa, acima das classes avançadas; por isso também entrou.

  Lados: "direito" e "esquerdo" são SEMPRE de quem veste a camisa.
  Na tela a camisa está de frente para quem joga: o lado direito de quem
  veste aparece à ESQUERDA da tela.

  Coordenadas: a camisa inteira (frente e mangas) fica num painel só, "frente".
  Escala: 6 unidades = 1 cm. As medidas das mangas (1,5 cm, 5 cm, 2 cm...)
  são as do quadro.

  Como a nota é calculada (por item):
    - Não colocado, ou fora da "area" certa ............ 0
    - Dentro da "area" e dentro da tolerância "tol" ..... 100
    - Dentro da "area", mas fora da tolerância .......... de 99 até o "piso"
      (padrão 70), perdendo "queda" pontos (padrão 8) por tolerância de distância.
      Peças de manga usam piso 85 e queda 5: acertar a manga já vale bem,
      porque numa camisa 2D a posição exata na manga é aproximada.
    - Regras de "ordem" trocadas (ex.: tira do clube abaixo do D1): no máximo 40
      para as peças da troca que não estão no ponto certo.
  A nota final é a média dos itens.
*/
(() => {
  const QUADRO = 'Quadro "Posição dos itens permitidos no uniforme" (Desbravadores, 10 a 15 anos)';
  const QUADRO_FAIXA = QUADRO + ', desenho com faixa';

  // Mangas: parte de cima redonda (centro cx,101; raio 39) e barra embaixo (y 206).
  // A manga direita de quem veste fica à esquerda da tela.
  const manga = (cx, folga) => {
    const r = 39 + folga, pts = [], fora = cx < 260 ? -1 : 1; // fora = lado de fora da manga

    for (let a = 180; a <= 360; a += 15) {
      const t = a * Math.PI / 180;
      pts.push(`${Math.round(cx + r * Math.cos(t))},${Math.round(101 + r * Math.sin(t))}`);
    }
    // canto de baixo à direita da tela, depois à esquerda (o lado de fora abre 2 unidades a mais)
    pts.push(`${cx + (fora < 0 ? 41 : 43) + folga},${206 + folga}`, `${cx - (fora < 0 ? 43 : 41) - folga},${206 + folga}`);
    return pts.join(' ');
  };
  const MANGA_D = 73, MANGA_E = 447;

  // Texto em arco (letra por letra), usado na tira do nome do clube.
  const arco = (txt, cx, cy, r, passo, tam, cor) => {
    const n = txt.length, ini = 270 - passo * (n - 1) / 2;
    return [...txt].map((ch, i) => {
      if (ch === ' ') return '';
      const a = ini + passo * i, t = a * Math.PI / 180;
      const x = (cx + r * Math.cos(t)).toFixed(1), y = (cy + r * Math.sin(t)).toFixed(1);
      return `<text x="${x}" y="${y}" dy=".35em" transform="rotate(${a + 90} ${x} ${y})" text-anchor="middle" font-size="${tam}" font-weight="800" font-family="Barlow,Arial,sans-serif" fill="${cor}">${ch}</text>`;
    }).join('');
  };

  // Escudo com a espada (aparece no D1, no D2 e no prendedor).
  const escudo = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
    <path d="M-16,-14 H16 V0 Q16,12 0,20 Q-16,12 -16,0 Z" fill="#fff" stroke="#f6c62f" stroke-width="2.4"/>
    <g transform="rotate(-32)"><path d="M-12,-1.6 H20 L24,0 L20,1.6 H-12 Z" fill="#1f3c8c"/><rect x="-13.5" y="-7" width="2.6" height="14" rx="1" fill="#1f3c8c"/><rect x="-20" y="-1.4" width="7" height="2.8" fill="#1f3c8c"/><circle cx="-21" cy="0" r="2.2" fill="#1f3c8c"/></g></g>`;

  // Pins das classes (círculo colorido com um triângulo branco pequeno)
  const pin = (cx, cor, borda) => `<circle cx="${cx}" cy="11" r="9.5" fill="${cor}" stroke="${borda}" stroke-width="1.5"/><path d="M${cx - 4},7.5 L${cx + 4},7.5 L${cx},14.5 Z" fill="none" stroke="#ffffffcc" stroke-width="1.3" stroke-linejoin="round"/>`;
  // Barretas das classes avançadas: cor da classe, amarelo, cor da classe
  const barreta = (x, y, cor) => `<g stroke="#00000055" stroke-width=".8"><rect x="${x}" y="${y}" width="14" height="14" fill="${cor}"/><rect x="${x + 14}" y="${y}" width="14" height="14" fill="#f5d20f"/><rect x="${x + 28}" y="${y}" width="14" height="14" fill="${cor}"/></g>`;
  const divisaV = (y, cor) => `<polyline points="10,${y} 30,${y + 10} 50,${y}" fill="none" stroke="#fff" stroke-width="8" stroke-linejoin="miter"/><polyline points="10,${y} 30,${y + 10} 50,${y}" fill="none" stroke="${cor}" stroke-width="5.4" stroke-linejoin="miter"/>`;

  window.DADOS = {
    titulo: 'Uniforme de gala — camisa',
    fonteGeral: QUADRO,

    /* Peças. alvo = onde o ponto de encaixe (ancora) deve ficar.
       tam = tamanho da peça no painel. ancora = ponto que segue o dedo/mouse
       (frações da largura e altura; padrão o centro). camada = maior fica por cima. */
    itens: [
      // ---------- Frente
      {
        id: 'lenco', nome: 'Lenço', painel: 'frente', alvo: { x: 260, y: 30 }, tol: { rx: 10, ry: 8 },
        area: { x: 210, y: 14, w: 100, h: 44 }, tam: { w: 92, h: 190 }, ancora: [0.5, 6 / 190], camada: 2,
        regra: 'Em volta do pescoço, por cima da gola, com as pontas caindo na frente.', fonte: QUADRO,
        arte: { vb: '0 0 92 190', svg: '<path d="M0,20 Q46,-10 92,20 L82,25 Q46,4 10,25 Z" fill="#f4c20d" stroke="#b08a06" stroke-width="2" stroke-linejoin="round"/><path d="M41,99 L49,99 L40,184 L27,177 Z" fill="#f4c20d" stroke="#b08a06" stroke-width="2" stroke-linejoin="round"/><path d="M43,99 L51,99 L65,177 L52,184 Z" fill="#e3ae05" stroke="#b08a06" stroke-width="2" stroke-linejoin="round"/><path d="M0,20 L12,25 L51,96 L42,101 Z" fill="#f7cc1c" stroke="#b08a06" stroke-width="2" stroke-linejoin="round"/><path d="M92,20 L80,25 L41,96 L50,101 Z" fill="#e8b408" stroke="#b08a06" stroke-width="2" stroke-linejoin="round"/><path d="M12,16 Q46,-2 80,16" fill="none" stroke="#fff6c2" stroke-width="2" opacity=".75"/>' }
      },
      {
        id: 'prendedor', nome: 'Prendedor do lenço', painel: 'frente', alvo: { x: 260, y: 122 }, tol: { rx: 6, ry: 8 },
        area: { x: 238, y: 92, w: 44, h: 60 }, tam: { w: 15, h: 25 }, camada: 3,
        regra: 'Prende as duas pontas do lenço, no meio do peito.', fonte: QUADRO,
        arte: { vb: '0 0 30 50', svg: '<rect x="2" y="1" width="26" height="48" rx="4" fill="#ecc51c" stroke="#9a7a06" stroke-width="1.5"/><rect x="6" y="2" width="6" height="46" fill="#fff4b0" opacity=".85"/><rect x="22" y="2" width="5" height="46" fill="#c49b08" opacity=".8"/><polygon points="5,13 25,13 15,35" fill="#e8452a" stroke="#f7d23a" stroke-width="1.4" stroke-linejoin="round"/>' + escudo(15, 20.5, 0.24) }
      },
      {
        id: 'funcao', nome: 'Distintivo de função', painel: 'frente', alvo: { x: 178, y: 107 }, tol: { rx: 12, ry: 5 },
        area: { x: 122, y: 86, w: 112, h: 54 }, tam: { w: 50, h: 12 }, camada: 1,
        regra: 'Lado direito do peito, acima da tira com o nome.', fonte: QUADRO,
        arte: { vb: '0 0 100 24', svg: '<rect x="1" y="1" width="98" height="22" rx="1.5" fill="#e3262b" stroke="#a5151a" stroke-width="1"/><polygon points="8,6 24,6 16,20" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"/><path d="M13,9 H19 V12 Q19,15 16,16.5 Q13,15 13,12 Z" fill="none" stroke="#fff" stroke-width="1.1"/><text x="61" y="17.6" text-anchor="middle" font-size="15" font-weight="800" font-family="Barlow,Arial,sans-serif" fill="#fff" textLength="62" lengthAdjust="spacingAndGlyphs">FUNÇÃO</text>' }
      },
      {
        id: 'plaqueta', nome: 'Tira com o nome', painel: 'frente', alvo: { x: 178, y: 126 }, tol: { rx: 12, ry: 5 },
        area: { x: 122, y: 86, w: 112, h: 54 }, tam: { w: 62, h: 12 }, camada: 1,
        regra: 'Lado direito do peito, logo acima do bolso e abaixo do distintivo de função.', fonte: QUADRO,
        arte: { vb: '0 0 104 20', svg: '<rect x="1.5" y="1.5" width="101" height="17" fill="#eadcb8" stroke="#3e8a3a" stroke-width="2.6"/><text x="52" y="14.6" text-anchor="middle" font-size="12.5" font-weight="800" font-family="Barlow,Arial,sans-serif" fill="#111" letter-spacing="1">NOME</text>' }
      },
      {
        id: 'batismo', nome: 'Distintivo de batismo', painel: 'frente', alvo: { x: 178, y: 151 }, tol: { rx: 8, ry: 6 },
        area: { x: 134, y: 140, w: 88, h: 30 }, tam: { w: 16, h: 17.6 }, camada: 1,
        regra: 'Centralizado na tampa do bolso direito.', fonte: QUADRO,
        arte: { vb: '0 0 40 44', svg: '<path d="M3,7 Q20,0 37,7 Q37,28 20,42 Q3,28 3,7 Z" fill="#141414" stroke="#d4a62a" stroke-width="2"/><path d="M9,29 Q14.5,26 20,29 Q25.5,26 31,29 L31,32.5 Q25.5,29.5 20,32.5 Q14.5,29.5 9,32.5 Z" fill="#d9b23a"/><g fill="none" stroke="#d9b23a" stroke-width="2.2" stroke-linecap="round"><path d="M14,26 Q12,18 19,11"/><path d="M20,26 Q19,17 25,9"/><path d="M26,26 Q27.5,20 23.5,15"/></g>' }
      },
      {
        id: 'excelencia', nome: 'Insígnia de excelência', painel: 'frente', alvo: { x: 342, y: 112 }, tol: { rx: 10, ry: 5 },
        area: { x: 286, y: 86, w: 112, h: 54 }, tam: { w: 36, h: 8.1 }, camada: 1,
        regra: 'Lado esquerdo do peito, centralizada acima dos distintivos de classes avançadas.', fonte: QUADRO_FAIXA,
        arte: { vb: '0 0 80 18', svg: '<rect x="1" y="1" width="6" height="16" fill="#1c2f7a"/><rect x="7" y="1" width="3" height="16" fill="#fff"/><rect x="10" y="1" width="4" height="16" fill="#d9342b"/><rect x="14" y="1" width="52" height="16" fill="#f5d90a"/><rect x="66" y="1" width="4" height="16" fill="#d9342b"/><rect x="70" y="1" width="3" height="16" fill="#fff"/><rect x="73" y="1" width="6" height="16" fill="#1c2f7a"/><rect x="1" y="1" width="78" height="16" fill="none" stroke="#00000055" stroke-width="1"/>' }
      },
      {
        id: 'avancadas', nome: 'Classes avançadas', painel: 'frente', alvo: { x: 342, y: 128 }, tol: { rx: 10, ry: 5 },
        area: { x: 286, y: 86, w: 112, h: 54 }, tam: { w: 66, h: 16 }, camada: 1,
        regra: 'Distintivos de classes avançadas: lado esquerdo do peito, logo acima do bolso.', fonte: QUADRO,
        arte: { vb: '0 0 132 32', svg: barreta(45, 1, '#8a8c8f') + barreta(1, 17, '#1f6fc5') + barreta(45, 17, '#e0312b') + barreta(89, 17, '#2e9a3e') }
      },
      {
        id: 'regulares', nome: 'Classes regulares', painel: 'frente', alvo: { x: 342, y: 154 }, tol: { rx: 10, ry: 5 },
        area: { x: 298, y: 140, w: 88, h: 30 }, tam: { w: 46, h: 11 }, camada: 1,
        regra: 'Distintivos de classes regulares: lado a lado, na tampa do bolso esquerdo.', fonte: QUADRO,
        arte: { vb: '0 0 92 22', svg: pin(11, '#1f6fc5', '#134a86') + pin(34, '#e0312b', '#962019') + pin(57, '#45a33a', '#2b6e24') + pin(80, '#cfd0d2', '#8f9194') }
      },

      // ---------- Manga direita (à esquerda da tela)
      {
        id: 'tarja', nome: 'Tira do nome do clube', painel: 'frente', alvo: { x: MANGA_D, y: 86 }, tol: { rx: 10, ry: 8 }, piso: 85, queda: 5,
        area: { pontos: manga(MANGA_D, 5) }, tam: { w: 64, h: 33.2 }, camada: 1,
        regra: 'Manga direita, 1,5 cm abaixo da costura do ombro (a tira tem 5 cm de altura).', fonte: QUADRO,
        arte: { vb: '0 0 100 52', svg: '<path d="M3,50 A47,47 0 0 1 97,50 L78,50 A28,28 0 0 0 22,50 Z" fill="#d8262c" stroke="#f4c20d" stroke-width="3" stroke-linejoin="round"/>' + arco('NOME DO CLUBE', 50, 50, 37.5, 10.5, 9.5, '#f8d53a') }
      },
      {
        id: 'emblema', nome: 'Emblema D1', painel: 'frente', alvo: { x: MANGA_D, y: 135 }, tol: { rx: 10, ry: 8 }, piso: 85, queda: 5,
        area: { pontos: manga(MANGA_D, 5) }, tam: { w: 46, h: 44.2 }, camada: 1,
        regra: 'Manga direita, 2 cm abaixo da tira do nome do clube (o emblema tem 7,5 cm).', fonte: QUADRO,
        arte: { vb: '0 0 100 96', svg: '<polygon points="2,2 98,2 50,94" fill="#f2c230" stroke="#b8860b" stroke-width="1.2" stroke-linejoin="round"/><polygon points="7,5 93,5 50,87" fill="#e0311f" stroke-linejoin="round"/><polygon points="9,7 91,7 83,21 17,21" fill="#f6c62f"/><text x="50" y="17.6" text-anchor="middle" font-size="9.5" font-weight="800" font-family="Barlow,Arial,sans-serif" fill="#c8102e" textLength="64" lengthAdjust="spacingAndGlyphs">DESBRAVADORES</text><polygon points="19,25 81,25 50,81" fill="none" stroke="#f6c62f" stroke-width="2" stroke-linejoin="round"/>' + escudo(50, 44, 0.9) + '<text x="50" y="75" text-anchor="middle" font-size="7" font-weight="800" font-family="Barlow,Arial,sans-serif" fill="#f6c62f">CLUBE</text>' }
      },

      // ---------- Manga esquerda (à direita da tela)
      {
        id: 'campo', nome: 'Emblema de campo', painel: 'frente', alvo: { x: MANGA_E, y: 88 }, tol: { rx: 10, ry: 8 }, piso: 85, queda: 5,
        area: { pontos: manga(MANGA_E, 5) }, tam: { w: 52, h: 34 }, camada: 1,
        regra: 'Manga esquerda, 1,5 cm abaixo da costura do ombro (o emblema tem 5,5 cm).', fonte: QUADRO,
        arte: { vb: '0 0 104 68', svg: '<path d="M3,38 L3,34 A49,31 0 0 1 52,3 L52,38 Z" fill="#6d6f72"/><path d="M52,38 L52,3 A49,31 0 0 1 101,34 L101,38 Z" fill="#d3d4d6"/><rect x="3" y="38" width="49" height="27" fill="#d3d4d6"/><rect x="52" y="38" width="49" height="27" fill="#6d6f72"/><path d="M3,65 L3,34 A49,31 0 0 1 101,34 L101,65 Z" fill="none" stroke="#1e3a22" stroke-width="4.5" stroke-linejoin="round"/>' }
      },
      {
        id: 'd2', nome: 'Emblema D2', painel: 'frente', alvo: { x: MANGA_E, y: 125 }, tol: { rx: 10, ry: 8 }, piso: 85, queda: 5,
        area: { pontos: manga(MANGA_E, 5) }, tam: { w: 44, h: 29.9 }, camada: 1,
        regra: 'Manga esquerda, 1 cm abaixo do emblema de campo (o emblema tem 5 cm).', fonte: QUADRO,
        arte: { vb: '0 0 100 68', svg: '<ellipse cx="50" cy="34" rx="47" ry="31" fill="#e9d51c" stroke="#2f7d32" stroke-width="3.5"/><g fill="none" stroke="#3c8c2e" stroke-width="1.3" opacity=".8"><ellipse cx="50" cy="34" rx="30" ry="31"/><ellipse cx="50" cy="34" rx="12" ry="31"/><path d="M50,3 V65 M9.7,18 H90.3 M3,34 H97 M9.7,50 H90.3"/></g><polygon points="29,11 71,11 50,59" fill="#e9452b" stroke="#f7c934" stroke-width="2.4" stroke-linejoin="round"/>' + escudo(50, 27, 0.5) }
      },
      {
        id: 'divisa', nome: 'Divisa de classe', painel: 'frente', alvo: { x: MANGA_E, y: 160 }, tol: { rx: 10, ry: 8 }, piso: 85, queda: 5,
        area: { pontos: manga(MANGA_E, 5) }, tam: { w: 27, h: 27.9 }, camada: 1,
        regra: 'Manga esquerda, 1 cm abaixo do emblema D2 (a divisa tem 4,6 cm).', fonte: QUADRO,
        arte: { vb: '0 0 60 62', svg: '<path d="M3,3 H57 V40 L30,59 L3,40 Z" fill="#d7c49c" stroke="#1e4a2a" stroke-width="4" stroke-linejoin="round"/>' + divisaV(11, '#a7a9ac') + divisaV(19, '#1f8f4e') + divisaV(27, '#e0402c') + divisaV(35, '#2147a0') }
      }
    ],

    /* Ordem: se as duas peças estão na área certa e a de "acima" ficou
       abaixo da outra, valem no máximo "teto" (a que estiver no ponto certo
       continua com 100). */
    ordem: [
      { acima: 'lenco', abaixo: 'prendedor', teto: 40, texto: 'O prendedor fica abaixo da volta do lenço.' },
      { acima: 'funcao', abaixo: 'plaqueta', teto: 40, texto: 'O distintivo de função fica acima da tira com o nome.' },
      { acima: 'excelencia', abaixo: 'avancadas', teto: 40, texto: 'A insígnia de excelência fica acima das classes avançadas.' },
      { acima: 'tarja', abaixo: 'emblema', teto: 40, texto: 'A tira do clube fica acima do emblema D1.' },
      { acima: 'campo', abaixo: 'd2', teto: 40, texto: 'O emblema de campo fica acima do D2.' },
      { acima: 'd2', abaixo: 'divisa', teto: 40, texto: 'O D2 fica acima da divisa de classe.' },
      { acima: 'campo', abaixo: 'divisa', teto: 40, texto: 'O emblema de campo fica acima da divisa de classe.' }
    ],

    /* Zonas só para dizer ONDE a peça foi parar (a nota não usa as zonas).
       Ordem importa: a primeira que contém o ponto é a usada. */
    zonas: [
      { painel: 'frente', nome: 'na frente do lenço', x: 238, y: 92, w: 44, h: 60 },
      { painel: 'frente', nome: 'na gola', x: 200, y: 14, w: 120, h: 78 },
      { painel: 'frente', nome: 'na manga direita', pontos: manga(MANGA_D, 0) },
      { painel: 'frente', nome: 'na manga esquerda', pontos: manga(MANGA_E, 0) },
      { painel: 'frente', nome: 'no ombro direito', x: 100, y: 36, w: 100, h: 50 },
      { painel: 'frente', nome: 'no ombro esquerdo', x: 320, y: 36, w: 100, h: 50 },
      { painel: 'frente', nome: 'acima do bolso direito', x: 116, y: 86, w: 122, h: 54 },
      { painel: 'frente', nome: 'acima do bolso esquerdo', x: 282, y: 86, w: 122, h: 54 },
      { painel: 'frente', nome: 'na tampa do bolso direito', x: 134, y: 140, w: 88, h: 30 },
      { painel: 'frente', nome: 'na tampa do bolso esquerdo', x: 298, y: 140, w: 88, h: 30 },
      { painel: 'frente', nome: 'no bolso direito', x: 134, y: 170, w: 88, h: 68 },
      { painel: 'frente', nome: 'no bolso esquerdo', x: 298, y: 170, w: 88, h: 68 },
      { painel: 'frente', nome: 'na frente da camisa, lado direito', x: 96, y: 14, w: 164, h: 400 },
      { painel: 'frente', nome: 'na frente da camisa, lado esquerdo', x: 260, y: 14, w: 164, h: 400 }
    ]
  };
})();
