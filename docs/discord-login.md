# Connexion Discord du bot officiel

La connexion Discord est désactivée par défaut. L’app utilise l’origine HTTPS officielle pour découvrir le service. Les installations auto-hébergées conservent le code de configuration et la saisie manuelle.

## Configuration du déploiement officiel

- Ajouter l’URI `https://<hôte-public-du-bot>/v1/discord-login/callback` aux redirections OAuth2 de l’application Discord et renseigner cette même URI dans `DISCORD_OAUTH_REDIRECT_URI`. L’hôte et le port doivent correspondre à `PUBLIC_WS_URL`, qui doit utiliser WSS.
- Renseigner la clé secrète OAuth2 dans `DISCORD_SECRET` dans le `.env` de Docker Compose. Compose la transmet au bot sous le nom `DISCORD_OAUTH_CLIENT_SECRET`. Le client OAuth est le `DISCORD_CLIENT_ID` du bot. Activer ensuite avec `DISCORD_LOGIN_ENABLED=true`. Compose monte le volume de données existant.
- Acheminer `/v1/discord-login/*` sur la même origine HTTPS que le WebSocket public. Derrière un proxy local, publier le port du processus sur `127.0.0.1` via `WS_BIND_ADDRESS`. Appliquer la limitation de débit par source à `POST /start` côté proxy pour protéger le stock borné de demandes en attente. Les routes du broker envoient `Cache-Control: no-store`.
- Pour ces routes, exclure des journaux du proxy, du CDN et de l’observabilité les chaînes de requête et l’en-tête `Location`, ainsi que les corps et les en-têtes d’autorisation. La requête du callback Discord contient le code OAuth et son état. Le navigateur reçoit ensuite un code MemeOver temporaire lié à l’app initiatrice.

Le bot conserve les sessions dans `data/discord-sessions.db`, distinct du registre `data/memeover.db`. Garder ce fichier et ses journaux SQLite privés. Une instance sert les demandes OAuth en cours. Après un redémarrage, l’ouverture de session en cours doit être relancée et les sessions existantes restent disponibles. Désactiver la fonction ferme ses API. À la réactivation, les sessions persistées peuvent reprendre si elles n’ont pas expiré.

## Contrat HTTP v1

Les chemins sont relatifs à `/v1/discord-login`. Les POST avec corps utilisent `Content-Type: application/json`.

| Requête | Entrée | Résultat |
| --- | --- | --- |
| `GET /capability` | | `{enabled: boolean}` |
| `POST /start` | `{port, challenge}` | `{authorizationUrl}` sur `https://discord.com/oauth2/authorize` |
| `GET /callback` | Retour de Discord avec `state` et `code` ou `error=access_denied` | Redirection HTTP 303 vers `http://127.0.0.1:<port>/discord-login/callback?code=<code-opaque>` |
| `POST /exchange` | `{code, verifier}` | `{token, account: {id, name}}` |
| `GET /guilds` | `Authorization: Bearer <token>` | `{account: {id, name}, guilds: [{id, name, status, canManage}]}` |
| `POST /guilds/:guildId/connection` | `Authorization: Bearer <token>` | `{guildId, token, wsUrl}` avec le jeton de connexion de l’overlay |
| `DELETE /session` | `Authorization: Bearer <token>` | HTTP 204, y compris si le jeton de session a déjà expiré ou a été révoqué |

L’app génère 32 octets aléatoires, les encode comme `verifier` hexadécimal minuscule et transmet le SHA-256 de cette chaîne ASCII, en hexadécimal minuscule, comme `challenge`. Elle écoute sur un port local compris entre 1024 et 65535. Le consentement dispose de cinq minutes, puis le code opaque de retour d’une minute. L’état de consentement et le code de retour sont à usage unique. Un état manquant, expiré ou consommé reçoit `invalid_return` sans redirection. Lors d’un refus, un état encore valide permet le retour local et l’échange répond `access_denied`. Si le bot a consommé le code de retour avant une erreur Discord, recommencer via `/start`.

`status` vaut `ready` quand le serveur est configuré et `needs_setup` sinon. La liste relit les noms et les états de configuration à chaque appel et retire les serveurs que le bot a quittés. Pour voir un serveur rejoint depuis la connexion ou des droits modifiés, ouvrir une nouvelle session via Discord. `canManage` est une indication issue du consentement pour les propriétaires et les membres disposant de `Administrator` ou `ManageGuild`, comme pour la commande de configuration. Lors de la sélection, la vérification serveur utilise l’identité du membre conservée dans la session et l’état actuel renvoyé par Discord.

| Statut | Code d’erreur JSON `{error}` |
| --- | --- |
| 400 | `invalid_request`, `invalid_return` |
| 401 | `session_expired` pour un jeton absent, invalide, révoqué ou expiré |
| 403 | `access_denied`, `not_member` |
| 409 | `needs_setup` |
| 429 | `rate_limited`, avec `Retry-After: 1` en cas de saturation temporaire |
| 503 | `disabled`, `discord_unavailable`, `service_unavailable` |

## Droits Discord et validation en conditions réelles

- `identify` lit l’identité sans adresse e-mail et `guilds` fournit les serveurs de la personne et ses droits au moment où elle autorise le bot. Discord documente une réponse par défaut de 200 serveurs, sa limite pour un utilisateur, et précise que la pagination est inutile dans ce cas. Voir [User Resource](https://docs.discord.com/developers/resources/user#get-current-user-guilds) et [OAuth2](https://docs.discord.com/developers/topics/oauth2).
- Avant chaque remise des paramètres d’un serveur, le bot appelle [Get Guild Member](https://docs.discord.com/developers/resources/guild#get-guild-member) avec son jeton Bot. Discord indique l’intent privilégié `GUILD_MEMBERS` sur la liste des membres. La consultation d’un membre précis ne requiert aucun intent ou rôle supplémentaire dans sa documentation. Un membre absent ou encore soumis au filtrage des nouveaux membres reçoit `not_member`. Une réponse Discord inexploitable donne une erreur réessayable.
- Sur un déploiement de test HTTPS avec une application Discord de test, vérifier le consentement dans le navigateur et le retour à l’app, puis le refus du consentement. Vérifier qu’un membre ordinaire reçoit les paramètres sur un serveur prêt et qu’il ne les reçoit plus s’il quitte le serveur. Examiner les journaux de l’ensemble du trajet sur des données de test avant d’activer le service officiel.

## Confidentialité de la connexion Discord

Discord communique à MemeOver un identifiant de compte, un nom et la liste des serveurs pour trouver les serveurs communs et indiquer les droits de configuration. Pour chaque session, le bot garde l’identifiant, le nom, les identifiants des serveurs communs, l’indication de droit de configuration et la date de dernière utilisation. Il conserve seulement une empreinte du jeton de session et écarte les jetons OAuth Discord après l’ouverture de la session.

Une personne dispose de cinq sessions. La sixième connexion révoque celle utilisée le moins récemment. Une session expire après trente jours d’inactivité. La déconnexion depuis l’app révoque sa session sur le bot. L’autorisation accordée dans Discord peut être retirée séparément depuis ses applications autorisées. La session MemeOver et la connexion de l’overlay reposent sur des jetons différents. Déconnecter Discord laisse utilisables les paramètres d’overlay déjà enregistrés. Un responsable du serveur peut renouveler le jeton d’overlay avec `/memeover rotate`.

## Discord sign-in privacy

Discord shares an account identifier, display name and guild list with MemeOver to find mutual servers and show setup permissions. For each session the bot stores the account identifier and display name, mutual server identifiers, setup-permission hints and the last-used time. It stores a fingerprint of the session token and discards Discord OAuth tokens after sign-in.

Each person can keep five sessions. Signing in a sixth time revokes the least recently used session. Sessions expire after thirty days without activity. Signing out in the app revokes that session on the bot. You can separately remove the Discord authorization from Authorized Apps. The overlay uses its own server token. Signing out leaves previously saved overlay credentials usable. A server manager can rotate that token with `/memeover rotate`.

The official deployment uses an HTTPS OAuth callback at `/v1/discord-login/callback` on the public bot host. After registering the callback in Discord, set `DISCORD_LOGIN_ENABLED=true`, `DISCORD_SECRET`, and `DISCORD_OAUTH_REDIRECT_URI` in the Compose environment. Compose passes the secret to the bot as `DISCORD_OAUTH_CLIENT_SECRET`. Keep OAuth query strings, redirect locations, authorization headers, and bodies out of the proxy and observability logs.
