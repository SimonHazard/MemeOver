# Plans de contribution

| Plan | État | Prochaine étape |
| --- | --- | --- |
| [073 · Médias intégrés par Discord](073-broadcast-discord-resolved-embeds-through-media-proxy.md) | Correctif CDN couvert par les tests du bot | Vérifier le GIF favori expiré dans Discord et la lecture dans la WebView Tauri. La prise en charge de nouveaux proxys reste suspendue aux critères du plan. |
| [080 · Connexion Discord côté bot](080-bot-discord-login-broker.md) | Implémenté et vérifié avec Discord simulé | Tester le retour navigateur avec un bot de test configuré avant activation sur le bot officiel. |
| [081 · Choix du serveur dans l’app](081-app-discord-login-and-server-picker.md) | Intégré à l’assistant et à la carte de connexion du tableau de bord | Vérifier le retour réel de Discord avec les applications macOS et Windows avant l’activation officielle. |
| 082 · Associer un overlay à un compte Discord | Piste | Reprendre après 080 et 081 si une fonctionnalité concrète nécessite de cibler l’overlay d’un membre. |
| [083 · Sortie de l’identité Memo](083-memo-rebranding-release-acceptance.md) | Identité livrée, recette complémentaire ouverte | Vérifier la mise à jour depuis une installation existante, les fenêtres natives et OBS en direct. |
| [084 · Primitives ui-sdk et chargement Skeleton](084-ui-sdk-skeleton.md) | Livré, recette complémentaire ouverte | Compléter la recette sur Windows, Linux et OBS en direct. |

Les fiches numérotées décrivent le travail ouvert à la contribution. Le [contexte produit](../CONTEXT.md) décrit le comportement livré. À la reprise d’une fiche, indiquer la révision de départ et le critère à vérifier. À la clôture, reporter les décisions durables dans la documentation concernée et retirer la fiche de cet index.

Placer les brouillons et captures de travail dans `plans/local/`, ignoré par Git. Anonymiser les exemples avant de les joindre à une contribution publique.
