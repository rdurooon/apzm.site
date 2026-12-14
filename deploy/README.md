# Deploy do Amapá Zombies

O Docker Compose sobe o aplicativo com Gunicorn. Quando o `cloudflared` roda no mesmo host, configure a origem HTTP do Cloudflare Tunnel como `http://127.0.0.1:5000`. Esse é o endereço publicado pelo Compose por padrão.

O checkout é o contexto de build. O estado fica em `../runtime` por padrão. Use um caminho absoluto em `.env` no servidor:

```dotenv
APZM_STATE_DIR=/home/parafal/amapa-zombies/runtime
APZM_HTTP_BIND=127.0.0.1:5000
SESSION_COOKIE_SECURE=1
```

Se o `cloudflared` estiver em outra máquina ou contêiner, configure em `APZM_HTTP_BIND` um endereço do host alcançável pelo conector e use esse endereço na origem do túnel. Em produção, use `SESSION_COOKIE_SECURE=1` para a navegação via HTTPS. Para desenvolvimento local por HTTP, use o padrão `0`.

## Primeira subida

Com Docker Engine e o plugin Docker Compose disponíveis, rode na raiz:

```sh
docker compose up -d --build --wait
docker compose logs --tail=100 app
```

Um ambiente vazio inicializa um banco novo. Em produção, migre os dados existentes antes da primeira subida. Os volumes cobrem o banco e as chaves, PDFs, cards, títulos, capas, notícias e imagens de parceiros. A imagem inclui as duas artes padrão de CZBR. As artes da Bonnarch Studios e os uploads de parceiros ficam no diretório persistente `images/parceiros` de `APZM_STATE_DIR`.

## Migração do layout antigo

Faça a migração na máquina do deploy, usando os dados atuais do servidor. A cópia de análise serve para identificar caminhos. Os comandos abaixo presumem o layout antigo `amapa-zombies/apzm.site` e criam um checkout separado para manter a instalação anterior disponível durante a validação.

```sh
cd /home/parafal/amapa-zombies
git clone https://github.com/rdurooon/apzm.site.git apzm-deploy
cd apzm-deploy
docker compose config --quiet
docker compose build app
```

Depois que os arquivos de deploy estiverem na branch publicada, crie o `.env` conforme o exemplo e confirme o endereço da origem do túnel. Com o build pronto, pare o stack antigo e copie o estado. Use um diretório `runtime` novo:

```sh
cd /home/parafal/amapa-zombies
umask 077
mkdir runtime
docker compose stop
mkdir runtime/images
test -s apzm.site/data/apzm_database.db
test -s apzm.site/data/fernet.key
test -s apzm.site/data/secret_key.key
cp -a apzm.site/data runtime/data
for folder in cards titles covers news parceiros; do
    if [ -d "apzm.site/static/images/$folder" ]; then
        cp -a "apzm.site/static/images/$folder" "runtime/images/$folder"
    fi
done
```

Execute esse bloco em uma sessão com `set -e` para interromper a migração se um teste ou cópia falhar. A origem correta no layout antigo é `apzm.site/data`, montada dentro de `/app` pelo Compose antigo. A pasta `data` ao lado do checkout não era montada no aplicativo.

```sh
cd /home/parafal/amapa-zombies/apzm-deploy
docker compose up -d --wait
curl -fsS http://127.0.0.1:5000/robots.txt
```

Confirme pelo domínio que os cards, as histórias, seus PDFs, as imagens e o login funcionam. Durante a janela de migração, se a validação falhar antes de aceitar novas alterações no site, pare o stack novo com `docker compose stop` e reinicie o stack antigo com `docker compose start` no diretório pai.

## Atualizações e recuperação

Execute `bash update_site.sh` no checkout de deploy:

1. O script entra na raiz do checkout e verifica se está na branch `main` e se o Git está limpo.
2. Lê `APZM_STATE_DIR` da configuração do Compose, confirma que o banco existe e prepara o diretório de backups. O padrão é um diretório irmão do estado, por exemplo `runtime-backups` para `runtime`. Use `APZM_BACKUP_DIR` para definir outro destino.
3. Guarda o commit atual para eventual recuperação e faz `git pull --ff-only origin main`. O pull atualiza os arquivos versionados do checkout. O estado persistente fica fora dele.
4. Constrói a imagem com o código e as dependências da versão baixada. O aplicativo anterior continua atendendo durante o pull e o build.
5. Prepara um arquivo de backup com nome único em UTC e para o aplicativo. A indisponibilidade começa aqui. Com o SQLite fechado, arquiva as pastas `data` e `images` em formato tar compactado. O arquivo inclui o banco, as chaves, as credenciais SMTP quando presentes, os PDFs e as imagens persistentes.
6. Se o arquivamento falhar, tenta religar o contêiner anterior e encerra com erro. Com o backup concluído, informa seu caminho e o commit anterior.
7. Recria o aplicativo com a imagem nova e monta os mesmos diretórios persistentes. A inicialização usa os dados existentes e pode aplicar ajustes de esquema previstos pelo próprio aplicativo.
8. Aguarda até 120 segundos pela subida e pela checagem HTTP do Gunicorn em `/robots.txt`. O script imprime o commit ativo se essa verificação passar. Confira o domínio público separadamente para validar o túnel.

O backup cobre o estado do aplicativo. A configuração do túnel e o `.env` do checkout ficam fora do arquivo, portanto guarde-os separadamente. Restrinja o acesso aos backups, pois contêm o banco e as chaves.

Se a subida falhar, consulte `docker compose ps` e `docker compose logs --tail=100 app`. Para voltar à versão anterior, pare o aplicativo, extraia o backup em **um diretório novo** e aponte `APZM_STATE_DIR` para o estado restaurado. Use um checkout do commit anterior impresso pelo script, com o mesmo `.env` ajustado e o mesmo nome de projeto Compose. Reconstrua e valide a subida. A restauração volta os dados ao momento do backup. Preserve o diretório atual caso precise recuperar alterações feitas após a atualização.
