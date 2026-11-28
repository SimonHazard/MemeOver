# 081 · Choisir un serveur Discord dans l’app

**Implémenté sur le contrat HTTP v1 du [plan 080](080-bot-discord-login-broker.md).** Le tableau de bord et l’assistant proposent de choisir un serveur Discord du bot officiel. Le retour OAuth avec Discord réel sous Windows et macOS reste à vérifier avant activation officielle.

## Parcours

1. Quand le bot officiel propose la connexion Discord, la carte de connexion s’ouvre sur ce parcours. **Connexion classique** reste en dessous, inchangée, pour le code de configuration, les champs manuels et les bots auto-hébergés. Elle est dépliée pour une connexion classique déjà enregistrée et repliée après une connexion choisie via Discord. Si la connexion Discord est désactivée, seule la connexion classique s’affiche. Avec un bot auto-hébergé, l’app contacte le bot officiel uniquement sur demande.
2. « Continuer avec Discord » ouvre Discord dans le navigateur en passant par le bot officiel. La personne peut annuler l’attente dans l’app. Une connexion réussie affiche son compte et ses serveurs communs avec le bot officiel.
3. Chaque serveur prêt se connecte depuis sa ligne, et le serveur enregistré est marqué comme actuel. Pour un serveur qui nécessite une configuration, l’app explique la prochaine action selon les droits du membre. Prévoir une liste vide, l’actualisation, la déconnexion et une erreur avec possibilité de réessayer.
4. La validation du serveur enregistre les paramètres reçus du bot officiel via l’action existante et reconnecte l’overlay. La personne n’a ni adresse de bot à saisir ni token à copier.

## Critères d’acceptation

- Exercer le parcours dans le formulaire réel, en français et en anglais, avec les composants et les actions existants. Vérifier que changer de serveur ou annuler préserve les autres modifications du formulaire.
- Conserver la session sur la machine, associée au bot officiel. Exclure les identifiants des profils exportés, des liens de source navigateur et des journaux. Une réponse tardive après une annulation ou un changement de parcours ne doit pas appliquer une connexion.
- Couvrir les cas d’annulation, d’expiration, d’indisponibilité de la connexion Discord et de renouvellement d’un code de serveur. Vérifier qu’un bot auto-hébergé reste utilisable via la connexion classique. Maintenir les permissions du parcours natif dans la fenêtre des réglages.
- Tester le formulaire avec les événements natifs simulés, puis vérifier le retour réel de Discord vers l’app sur Windows et macOS. Documenter en français et en anglais la conservation et la révocation de la session avec la fonctionnalité.
