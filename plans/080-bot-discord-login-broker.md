# 080 · Connexion Discord facultative côté bot

**Implémenté côté bot et vérifié avec Discord simulé.** La connexion facultative est destinée au bot officiel. Les bots auto-hébergés utilisent le code de configuration ou la saisie manuelle. Le [contrat HTTP et la procédure de mise en service](../docs/discord-login.md) décrivent la configuration et le parcours restant à vérifier en conditions réelles. L’interface de l’app relève du [plan 081](081-app-discord-login-and-server-picker.md).

## Architecture

- Le navigateur système ouvre le consentement Discord. Le bot officiel effectue l’échange OAuth côté serveur et conserve son secret client. L’app reçoit le résultat via un retour local à usage unique lié à la demande qu’elle a initiée.
- Le bot utilise l’identité et la liste des serveurs Discord pour afficher les serveurs communs. La liste distingue un serveur prêt d’un serveur qui nécessite encore la configuration par un responsable.
- L’app utilise une session MemeOver révocable. Le bot conserve une empreinte du jeton dans un stockage distinct du registre des serveurs. Avant de remettre les paramètres de connexion à un overlay, il revérifie l’appartenance au serveur auprès de Discord.
- Le bot officiel indique si la connexion Discord est disponible. L’adresse du service OAuth officiel est fournie par l’app. La configuration OAuth et l’URI de redirection sont gérées sur le déploiement officiel.

## Décisions

- Une personne peut conserver cinq sessions. La sixième connexion révoque la session utilisée le moins récemment. Le bot expire les sessions après trente jours d’inactivité et supprime leurs données de sa base dédiée.
- Le bot utilise les autorisations OAuth `identify` et `guilds` pendant l’ouverture de la session. Une nouvelle autorisation actualise l’adhésion et les droits affichés. La liste relit le nom et l’état de configuration des serveurs lors de chaque actualisation.
- L’appel [Get Guild Member](https://docs.discord.com/developers/resources/guild#get-guild-member) revérifie l’appartenance avant de remettre les paramètres. Discord documente l’intent privilégié `GUILD_MEMBERS` pour la liste des membres, sans l’exiger pour la lecture d’un membre précis. Il reste à exercer ce parcours avec un bot de test configuré.

## Critères pour accepter une implémentation

- Avec un fournisseur Discord simulé et une base temporaire, couvrir la connexion désactivée, la connexion réussie, le refus d’accès, l’expiration, la réutilisation d’un retour déjà consommé, la déconnexion et le redémarrage du bot.
- Vérifier qu’un membre ayant quitté le serveur ne reçoit plus ses paramètres de connexion. Une indisponibilité temporaire de Discord doit permettre de réessayer.
- Vérifier que les journaux ne contiennent aucun code ou jeton de session. Exercer séparément l’aller-retour dans le navigateur avec un bot configuré et des identifiants de test.
