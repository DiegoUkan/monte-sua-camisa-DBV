# Monte sua camisa

Jogo para os Desbravadores treinarem onde vai cada peça na camisa cáqui do uniforme de gala masculino, com painel do diretor.

- **Jogo:** `http://SEU-SERVIDOR:8080/`. A pessoa informa o nome, arrasta as peças sem nenhuma dica e pede a nota. A nota mostra, na própria camisa, onde cada peça devia ficar.
- **Painel do diretor:** num link secreto e comprido, `http://SEU-SERVIDOR:8080/admin/<chave>/`. Não tem senha: quem tem o link entra; sem ele, o painel nem aparece (o endereço `/admin` dá "página não encontrada"). Mostra o ranking, quantas vezes cada pessoa treinou, o tempo de treino, a nota média, a melhor e a última nota, o histórico de cada treino e as peças em que mais erram. Também baixa tudo numa planilha (CSV).
- **Banco de dados:** SQLite, no próprio servidor (`/DATA/AppData/monte-sua-camisa/data/treinos.db` no CasaOS). Nada sai do seu servidor.

![Camisa completa](docs/camisa-completa.png)

## Instalar no CasaOS (Docker)

A cada push na `main`, a action `.github/workflows/imagem-docker.yml` publica
`ghcr.io/diegoukan/monte-sua-camisa-dbv:latest` (amd64 e arm64).

1. Como o repositório é privado, a imagem também é. Se o CasaOS ainda não estiver logado no registro do GitHub,
   rode no terminal dele (SSH) `docker login ghcr.io -u DiegoUkan` e use como senha um token do GitHub (classic)
   com `read:packages`. Se já fez isso para outro app seu, não precisa repetir.
2. Copie o [`docker-compose.yml`](docker-compose.yml).
3. No CasaOS: App Store, depois **+** (*Custom Install*), depois **Import**, e cole o arquivo.
4. Abra `http://IP-DO-CASAOS:8080` (jogo).
5. Pegue o link do painel do diretor (veja abaixo) e guarde nos favoritos.

Para usar outra porta, troque o `8080` em `ports` e em `port_map`.

Em outro servidor com Docker, o mesmo arquivo funciona com `docker compose up -d` (troque a pasta do volume se
não existir `/DATA`). Para gerar a imagem na própria máquina: `docker build -t ghcr.io/diegoukan/monte-sua-camisa-dbv:latest .`

## Link do painel do diretor

No primeiro início o servidor sorteia uma chave de 43 letras e números (impossível de adivinhar) e guarda em
`/DATA/AppData/monte-sua-camisa/data/link-admin.txt`. O link continua o mesmo depois de reiniciar ou atualizar o app.
Para ver o link:

- no CasaOS, abra os registros (*logs*) do app: a linha `Painel do diretor` mostra o caminho `/admin/<chave>/`;
- ou, no terminal do CasaOS:

```bash
docker logs monte-sua-camisa | grep admin
```

- ou leia o arquivo: `sudo cat /DATA/AppData/monte-sua-camisa/data/link-admin.txt`.

O endereço fica `http://IP-DO-CASAOS:8080/admin/<chave>/`. Dentro do painel, o botão **Copiar link do painel** copia o endereço.

**Se o link vazar**, apague o arquivo e reinicie o app: sai um link novo e o antigo para de funcionar.

```bash
sudo rm /DATA/AppData/monte-sua-camisa/data/link-admin.txt
docker restart monte-sua-camisa
```

## HTTPS (recomendado)

Como o link é a única chave do painel, se o site for acessado pela internet coloque-o atrás do proxy reverso que você já usa (Nginx Proxy Manager, Traefik, Caddy...) com HTTPS, para o link não passar aberto pela rede. Nesse caso, ponha `CONFIAR_PROXY: "1"` no `docker-compose.yml`, para o servidor reconhecer o IP real de quem acessa.

## Atualizar

Mudanças enviadas para a `main` geram uma imagem nova em poucos minutos (aba *Actions* do GitHub).
Depois, no terminal do CasaOS:

```bash
docker pull ghcr.io/diegoukan/monte-sua-camisa-dbv:latest
docker rm -f monte-sua-camisa
```

E inicie o app de novo pelo CasaOS (ou reinstale colando o mesmo YAML). Os treinos ficam na pasta
`/DATA/AppData/monte-sua-camisa/data` e continuam lá.

Só reiniciar o app no CasaOS **não** baixa a versão nova: é preciso o `docker pull` acima. Para conferir qual versão
está rodando, olhe o canto de baixo do jogo (por exemplo `v1.5`) ou abra `http://IP-DO-CASAOS:8080/api/saude`.
Ela também aparece na primeira linha do log do app. O número fica em `public/versao.js`.

O servidor põe uma impressão digital do conteúdo no endereço de cada script (`jogo.js?v=...`). Por isso o celular
sempre baixa o código novo depois de uma atualização, mesmo atrás do Cloudflare, que manda o navegador guardar
arquivos `.js` por 4 horas.

## Backup do banco

```bash
docker exec -u node monte-sua-camisa node --disable-warning=ExperimentalWarning -e "new (require('node:sqlite').DatabaseSync)('/data/treinos.db').exec(\"VACUUM INTO '/data/backup.db'\")"
```

O arquivo aparece em `/DATA/AppData/monte-sua-camisa/data/backup.db`.

## Onde mudar as regras

Tudo o que é regra fica em `public/dados.js`: as peças, o ponto certo de cada uma, a tolerância da nota (quanto pode errar e ainda tirar 100), a área que conta como "lugar certo" e as regras de ordem. Cada peça também tem `piso` (a nota mínima de quem acertou o lugar, mesmo longe do ponto exato) e `queda` (quanto a nota cai conforme se afasta). Hoje as peças do peito usam piso 70 e as da manga usam piso 85, porque numa camisa vista de frente a posição na manga é só aproximada. O servidor recalcula a nota com esse mesmo arquivo, então ninguém consegue enviar uma nota inventada.

As posições e os desenhos seguem o quadro "Posição dos itens permitidos no uniforme" (Desbravadores, feminino e masculino, 10 a 15 anos), na versão sem faixa. As medidas das mangas (1,5 cm, 5 cm, 2 cm, 7,5 cm...) são as do quadro, numa escala de 6 unidades por centímetro. A insígnia de excelência só aparece no desenho com faixa, mas fica na camisa, então também entrou no jogo. Os pins das classes regulares e as barretas das classes avançadas são uma peça só cada um, porque vão juntos.

## Rodar sem Docker

É preciso ter Node.js 22.13 ou mais novo. Não há dependências para instalar.

```bash
npm start
```

O banco fica em `dados/treinos.db` e o link do painel em `dados/link-admin.txt` (também aparece no terminal ao iniciar).
