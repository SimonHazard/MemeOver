# Idées produit en réserve

Les deux premières idées ont été mises en réserve le 22 octobre 2026. Ce registre
recense des pistes à réexaminer. Leur développement exige une demande explicite
de l'utilisateur. Aucun code, protocole ou réglage ne doit être conservé par
anticipation.

## Aide au diagnostic d'un overlay sans contenu

**Besoin possible :** aider une personne dont l'application est connectée mais
n'affiche pas les médias attendus.

**Piste à réexaminer :** commencer par des erreurs compréhensibles et un test
d'affichage local. Des contrôles supplémentaires sur les permissions, les salons
ou les filtres ne seraient pertinents que si des problèmes récurrents le
justifient. Une checklist complète et un journal d'événements ne sont pas des
exigences acquises.

**Avant toute demande d'implémentation :** recueillir des cas concrets, identifier
ce que les états de connexion et `/memeover status` n'expliquent pas, puis choisir
la réponse la plus simple. L'acceptation devrait vérifier un vrai parcours
Discord dans l'application native et une action utile pour l'utilisateur.

## Préchargement du prochain média

**Besoin possible :** réduire une attente perceptible ou une entrée visuellement
vide entre deux médias.

**Piste à réexaminer :** préparer uniquement le prochain élément de la file si des
mesures dans l'application native montrent un gain utile. Cache, blobs et attente
avant affichage ne sont pas des choix techniques validés pour une future version.

**Avant toute demande d'implémentation :** mesurer le comportement actuel avec de
vrais médias et comparer le résultat sur les mêmes scénarios. Une proposition
devrait démontrer le gain, borner la mémoire et les téléchargements, et vérifier
la lecture audio/vidéo, les restrictions réseau et la libération des ressources.

## Téléchargement de médias avec une instance Cobalt locale

**Besoin.** Télécharger un média depuis un lien YouTube, Instagram, TikTok ou une
autre plateforme compatible, directement depuis MemeOver. L'onglet fonctionne
aussi sans connexion Discord. Son résultat est un fichier enregistré sur le poste.

**Parcours proposé.** Au premier clic sur **Activer les téléchargements**,
MemeOver installe et démarre Cobalt en arrière-plan. Dans l'onglet
**Téléchargements**, l'utilisateur colle une URL, choisit **Vidéo** ou **Audio**
selon le média et indique où enregistrer le fichier. Si le lien contient plusieurs
médias, il peut choisir lesquels télécharger. L'onglet affiche la progression et
permet d'annuler ou d'ouvrir le dossier de destination. [API Cobalt](https://github.com/imputnet/cobalt/blob/a636575/docs/api.md)

**Fonctionnement proposé.** MemeOver présente sa propre interface et gère le
processus Cobalt, qui écoute uniquement sur `127.0.0.1`. Un téléchargement peut
continuer pendant que l'utilisateur change d'onglet. MemeOver arrête Cobalt à la
désactivation de la fonction ou à la fermeture de l'application. À l'activation,
préciser que les téléchargements utilisent la connexion de l'utilisateur et
qu'il lui revient de vérifier qu'il est autorisé à enregistrer le contenu.
[Configuration Cobalt](https://github.com/imputnet/cobalt/blob/a636575/api/src/core/env.js#L56-L62)

**À valider.** Utiliser l'image Docker officielle pour un premier essai, puis
évaluer une installation gérée par MemeOver avec Node.js et FFmpeg sur Windows,
macOS et Linux. Vérifier l'installation sur un poste vierge, le téléchargement
complet d'une vidéo YouTube avec son, la sélection d'un média dans une publication
Instagram et la libération des ressources après annulation ou fermeture. Des
fichiers YouTube vides ont été signalés en auto-hébergement. Vérifier les
obligations de redistribution de l'API AGPL si elle est fournie par MemeOver.
[Guide d'installation](https://github.com/imputnet/cobalt/blob/a636575/docs/run-an-instance.md) · [Incident YouTube](https://github.com/imputnet/cobalt/issues/1455) · [Licence de l'API](https://github.com/imputnet/cobalt/blob/main/api/LICENSE)

## Médias relayés par les proxys de Discord

**Besoin possible :** afficher les images et vidéos des aperçus Discord dont le
site d'origine n'est pas pris en charge, comme X ou Instagram.

**Constat.** Les aperçus X et Instagram observés étaient des miniatures fixes, et
YouTube fournissait une miniature ou un lecteur intégré.

**Avant toute demande d'implémentation :** recueillir des aperçus anonymisés qui
contiennent un vrai média, puis vérifier que leurs liens de proxy se lisent hors de
Discord plus d'une heure après leur capture. N'ajouter que des hôtes exacts et
vérifiés à la liste du bot et à la CSP de l'app.

## Associer un overlay à un compte Discord

**Besoin possible :** cibler l'overlay d'un membre précis d'un serveur.

**Avant toute demande d'implémentation :** partir d'une fonctionnalité concrète qui
en a besoin. La connexion Discord existante fournit déjà l'identité du membre.
