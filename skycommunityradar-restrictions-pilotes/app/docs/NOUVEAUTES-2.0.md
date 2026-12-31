# SkyRadar 2.0 - nouveautés

Notes tenues au fur et à mesure, pour préparer le compte rendu de sortie.

## Bugs corrigés

- **Carte fluide sur tous les aéroports** : la carte ne se fige plus quand on zoome ou dézoome sur un gros aéroport comme CDG. Seuls les noms réellement visibles à l'écran sont affichés.
- **Avions fixes au zoom** : les avions ne glissent plus sur la carte quand on zoome ou dézoome. Ils restent à leur place. Corrigé aussi sur Safari (Mac, iPhone, iPad), où l'avion restait figé à l'écran pendant une ou deux secondes et décrochait de sa route : il est maintenant toujours posé à sa place exacte.
- **Hold** : quand un contrôleur replace un avion sur son circuit d'attente en cliquant sur la carte, l'avion continue ses tours depuis cet endroit. Avant, il quittait l'attente et reprenait sa route.
- **Vol bloqué « En route »** : un vol dont le plan n'avait ni arrivée publiée ni point de descente restait en route au-dessus de sa destination. Il passe maintenant en approche.
- **Sortie d'attente** : « Sortir du hold » pouvait ne jamais se terminer. L'avion sort maintenant à la fin du tour prévu.
- **Fiche du vol** : le texte sous le trajet indique bien « Repoussage » et « Sur la piste » au bon moment, et on ne peut plus modifier le roulage de départ après l'atterrissage.
- **Carte** : une erreur invisible pouvait se produire en quittant la page du radar. « Nez vers le ouest » devient « nez vers l'ouest ».
- **Tracé des départs et des arrivées** : la route ne revient plus en arrière juste après la piste ou avant la finale. Les points du plan SimBrief qui obligeaient l'avion à faire un aller-retour (bout de piste, point de la piste opposée) sont écartés du tracé, et les demi-tours sont dessinés comme de vrais virages. Valable pour les vols créés à partir de la 2.0.

## Améliorations

- **Noms des taxiways visibles plus tôt** : ils apparaissent un peu avant les numéros de parking, sans se chevaucher.
- **Secteurs toujours visibles** : la limite et la couleur d'un centre ou d'une approche ouverte restent affichées même quand on zoome.
- **Nouvelle barre du haut** : plus moderne, avec des boutons animés. Elle ne garde que l'essentiel : logo, version, heure UTC, recherche, soutien, Discord, profil, notifications et déconnexion.
- **Recherche dans la barre du haut** : elle ne cache plus la carte et marche depuis toutes les pages. On cherche un aéroport par son code OACI, ou un vol par son indicatif. La touche « / » ouvre la recherche.
- **Rôle et langue dans le profil** : le choix du rôle (Pilote, ATC, formations) et de la langue se fait au début ou dans la page Profil.
- **Fréquences sur la carte** : une seule petite étiquette par aéroport, avec son code et une lettre par position ouverte (C centre, A approche, T tour, S sol ; G en anglais). Elle se place à côté de l'aéroport, sans le couvrir ni couvrir les avions. En passant la souris dessus, on voit les fréquences.
- **Routes refaites** : trait épais, plein pour la partie déjà volée et en pointillé pour la suite. Départ (SID) en vert, croisière en bleu, arrivée (STAR) en rose, avec le nom de la procédure. Les points sont des losanges et leurs noms ne se chevauchent plus, même dézoomé.
- **Postes de stationnement refaits** : chaque numéro est dans une petite étiquette sombre, sans nuage de points. Le poste du vol est en vert et entouré ; de loin, son nom reste affiché au bout d'un trait.
- **Postes sur les petits aéroports** : Biarritz, Pau, Tarbes, Quimper et les autres petits aéroports ont enfin des places de parking, trouvées automatiquement. Les vrais numéros sont utilisés quand ils existent (C1 à C7 à Biarritz). Sinon, SkyRadar crée des places sur les vrais parkings : leur numéro a un tiret (A-1, P-2) et n'est pas officiel.
- **Bons postes au bon aéroport** : un aéroport ne peut plus recevoir par erreur les postes de son voisin (Le Bourget avec ceux de CDG).
- **Zoom fluide** : à la molette et au trackpad, la carte suit le geste en continu au lieu d'avancer par petits crans. Les boutons + et − zooment deux fois plus.
- **Vrais avions pour les pilotes** : la silhouette sur la carte change selon l'appareil (moyen-courrier, gros porteur, quadriréacteur, avion à hélices, jet régional ou d'affaires, avion léger, hélicoptère).
- **Vue radar pour les ATC** : comme sur un vrai scope : un triangle qui pointe vers l'avant, un trait qui montre où il sera dans 2 minutes (plus il est rapide, plus le trait est long), des points derrière pour le chemin déjà fait, et une étiquette reliée par un trait : indicatif, départ, arrivée et statut.
- **Étiquettes des avions mieux rangées** : elles se placent toutes seules pour se chevaucher le moins possible.
- **Couleurs des zones** : centre en violet, approche en bleu, tour en rouge, sol en vert. Les zones ouvertes ressortent mieux, et s'éclaircissent quand on zoome sur l'aéroport.
- **Thème de Noël** : la mer prend un vert sapin bleuté qui va avec la terre, et le logo devient le vrai logo de Noël de SkyCommunity, avec son bonnet.
- **Thème de Noël, page de connexion** : feux d'artifice en fond (moins nombreux sur téléphone, absents si l'appareil demande moins d'animations) et musique de Noël. C'est « Carol of the Bells » en version orchestre (White_Records, gratuite sous licence Pixabay), en boucle ; elle n'est téléchargée que si elle est jouée. La musique démarre dès l'arrivée si le navigateur l'accepte, sinon au tout premier clic, toucher ou touche du clavier, le bouton « Musique » la coupe jusqu'à la prochaine visite ; elle s'arrête en quittant la page.
- **Icône sur iPhone** : le logo est moins zoomé, il ne touche plus les bords.
- **Le pilote contrôlé confirme ses étapes** : repoussage, roulage, alignement, décollage, atterrissage, parking… c'est lui qui clique. Le contrôleur donne la direction du repoussage, le roulage, la navigation et les vecteurs. Si le pilote ne réagit pas, le contrôleur peut confirmer à sa place 1 minute après que l'étape est devenue possible.
- **Vecteurs** : en visant sur la carte, une ligne montre le cap, le virage et la distance avant de cliquer. Elle reste affichée jusqu'à ce que le vecteur soit donné.
- **Aéroports de la route** : un point au début et à la fin de la route, avec le code de l'aéroport à côté, sans jamais recouvrir une fréquence ou un avion.
- **Zones des fréquences ouvertes** : elles restent affichées à tous les niveaux de zoom.
- **Zoom de la carte** : les routes et les zones restent collées à la carte pendant tout le mouvement (avant, elles pouvaient sauter pendant quelques images).
- **Flèche du repoussage** : elle disparaît en même temps que les noms des taxiways quand on dézoome.
- **Étiquettes des fréquences** : chaque service ouvert a sa petite case de couleur avec la lettre en blanc (C violet, A bleu, T rouge, S vert).
- **Onglets du contrôleur dans l'ordre du travail** : Fréquences, Strips, Vols actifs. Sans fréquence ouverte, le radar s'ouvre sur « Fréquences » ; avec une fréquence ouverte, sur « Strips ». Rien ne change pour les pilotes.
- **Deux approches qui se superposent** (CDG et Orly, Pau et Biarritz…) : chacune garde sa zone entière sur la carte. Dans la partie commune, c'est l'avion qui décide : il reste avec l'approche de son aéroport de départ, ou passe à celle de son aéroport d'arrivée. Un avion qui part de CDG n'est donc plus pris par Orly en passant au-dessus. L'ordre d'ouverture des fréquences ne compte plus. Un avion est contrôlé quand il est dans la zone dessinée ; les aéroports sans zone gardent un cercle de 30 NM. Les zones d'Amsterdam, New York, Los Angeles et San Francisco, mal attribuées, sont corrigées, et l'étiquette d'une approche se place dans sa zone.
- **Panneau de droite** (ordinateur) : il se réduit comme le menu de gauche, avec un bouton « Réduire » en bas, à la même hauteur. Réduit, il reste une petite barre avec une icône par onglet : un clic rouvre directement le bon. Le site se souvient du choix. Le bouton posé sur la carte est supprimé.
- **Fermer trop tôt** : une fréquence reste ouverte au moins 30 minutes, ou 1 heure dès qu'un avion est passé sous le contrôle de cette fréquence (son propre vol ne compte pas). Avant, « Fermer » et « Se déconnecter » affichent une alerte : temps déjà fait, temps demandé, avions passés, et le signalement qui sera envoyé au Responsable ATC. Le contrôleur peut fermer quand même.
- **Signalement automatique** : s'il ferme quand même, SkyRadar crée tout seul un signalement avec les heures, la durée et les avions. Le Responsable ATC et les administrateurs le reçoivent dans « Signalements » et dans la cloche ; le contrôleur le voit aussi, mais ne peut pas le traiter lui-même. Une connexion perdue, une relève ou une fermeture par Discord ne crée pas de signalement ; après une coupure de moins de 15 minutes, le temps déjà fait est gardé. Les administrateurs ne sont pas concernés : ni alerte, ni signalement automatique.
- **Pré-ouvertures** : nouvelle présentation, avec l'heure en grand, le temps restant, la fréquence et les trois positions de l'aéroport (approche, tour, sol) : déjà ouverte, pré-ouverte, au planning ou à prendre.
- **Pré-ouvrir une tour ou un sol** : possible seulement si les positions au-dessus sont ouvertes, pré-ouvertes ou au planning ATC à cette heure-là, par quelqu'un d'autre. Sinon le site l'explique et propose de pré-ouvrir l'approche (ou la tour), qui gère aussi ce qu'il y a en dessous.
- **Roulage d'arrivée** : proposé seulement à partir de l'atterrissage, au pilote comme au contrôleur. Avant, ni bouton ni rappel. Après une remise de gaz, il est à refaire au nouvel atterrissage.
- **Vol abandonné sur la piste** : si un avion posé ne bouge plus et que personne ne fait rien pendant 10 minutes, le vol est annulé tout seul et le pilote est prévenu dans la cloche. Dans les 5 dernières minutes, une alerte lui permet de dire « Je suis toujours là ». Depuis le 31 décembre, un vol arrivé au parking mais jamais terminé est aussi concerné. Après un redémarrage du site, le délai repart de zéro.
- **Étiquettes des approches** : chacune reste au milieu de sa propre zone, sans empiéter sur la voisine ; quand la zone est petite à l'écran, l'étiquette rétrécit.
- **Zones d'approche dans le monde** : Strasbourg, Chicago, Dallas, Toronto, Rome, Milan, Doha, São Paulo… ont maintenant leur vraie zone au lieu d'un cercle. L'étiquette d'une approche se place dans sa zone, partout.
- **Fermer sa fréquence** : un vrai bouton « Fermer », à côté de « Verrouiller », remplace la petite croix. Il demande une confirmation, pour éviter de fermer par erreur.
- **Verrouiller sa fréquence** : un contrôleur peut fermer son salon vocal aux nouveaux venus depuis le site (urgence…), puis le rouvrir. Ceux qui sont déjà dedans restent. Les autres membres voient « Fréquence verrouillée par le contrôleur ». Lui seul peut le faire, sur sa propre fréquence. **Ne marche qu'une fois le bot mis à jour** : voir `docs/BOT-VERROUILLAGE.md`. La liaison actuelle avec le bot ne change pas.
- **Déplacer un avion sur la carte (contrôleur)** : trois boutons clairs. « Replacer sur sa route » : l'avion suit la souris sur sa route, un clic à côté est refusé. « Placer librement » : l'avion s'arrête, puis « Continuer » lui fait rejoindre sa route en direct vers le point choisi (noté comme un direct). « Mettre en pause » / « Continuer ».
- **Position confirmée par le pilote** : quand le contrôleur déplace un avion, son pilote reçoit un message avec « Confirmer » et « Mauvaise position ». Le contrôleur voit la réponse. Rien n'est bloqué en attendant.
- **Une fréquence par semaine (ATC)** : chaque ATC inscrit au moins une fréquence au planning avant la date limite (le dimanche à 23h59, heure de Paris), puis l'ouvre sur l'horaire annoncé, au moins 1 heure s'il a du trafic (30 minutes sinon). Une ouverture non inscrite est un bonus. Après la date limite, tout le monde peut encore ajouter des créneaux dans la semaine : ils sont en plus, et n'évitent ni n'enlèvent le signalement de ceux qui n'avaient rien inscrit à temps. Une absence justifie seulement si elle couvre toute la semaine, ou le jour de la date limite (pour ne rien avoir inscrit), ou le jour de la fréquence inscrite si elle est posée avant l'horaire (pour ne pas l'avoir ouverte). Sinon, un signalement automatique part si rien n'est inscrit, ou si rien d'annoncé n'a été ouvert.
- **Absences trop tardives** : une absence posée après la date limite, ou après l'heure de la fréquence manquée, ne justifie rien et n'enlève jamais un signalement.
- **Absences répétées (ATC)** : si un ATC échappe à sa fréquence grâce à une courte absence deux semaines de suite, ou trois fois en huit semaines, le Responsable ATC et les administrateurs reçoivent une alerte (cloche, historique, Discord). Ce n'est pas un signalement.
- **Date limite réglable** : le Responsable ATC et les administrateurs la changent sur la page Planning, et voient qui n'est pas encore inscrit. Si elle est repoussée après coup, les signalements pas encore traités sont retirés. Première semaine : lundi 28/12 à 23h59.
- **Signalements automatiques sur Discord** : un message est préparé pour le salon de validation ATC (type `signalement_auto`), un seul par motif et par date limite.
- **Vols sautés** : un vol terminé en moins de la moitié du temps prévu ne compte plus (nombre de vols, heures, classement, compagnie, badges). Il reste dans l'historique, et le pilote est prévenu sur la fiche du vol. Les anciens vols sont jugés de la même façon ; les badges déjà gagnés restent.
- **Recaler depuis un point, sur téléphone** : la liste des points n'est plus coupée, le bouton « Recaler » est en dessous sur toute la largeur.
- **Recalage par le pilote contrôlé** : en vol, il peut corriger lui-même sa position le long de sa route (25 NM maximum en route, 10 NM en approche, une fois par minute, 100 NM vers l'avant sur tout le vol). Le contrôleur est prévenu et garde la main pendant un vecteur ou une attente.
- **Avis dès la fermeture d'une fréquence** : quand un contrôleur ferme, les pilotes en vol qu'il a contrôlés peuvent donner leur avis tout de suite, ou plus tard.
- **Compte Créateur** : ses avis sont publiés tout de suite, ses changements du planning sont appliqués sans validation (sur tous les créneaux), ses signalements sont validés d'office et il annule ses pré-ouvertures sans demande. Il peut aussi passer de Pilote à ATC à tout moment, et voler et contrôler en même temps.
- **Rôles complets** : la même liste partout (administration, profil, classement, choix du rôle), avec « Responsable Pilotes » et « Instructeur » qui manquaient. Chaque rôle a son icône et sa couleur.
- **Classement refait** : podium pour les trois premiers, puis la liste. Tous les membres inscrits apparaissent selon leur rôle ; ceux qui n'ont pas encore d'heures sont à la fin, sans numéro. Un clic ouvre le profil.
- **Planning ATC refait** : chaque ouverture est une barre sur les heures de la journée, avec la même lettre et la même couleur que sur la carte. En haut : ce qui est prévu en ce moment et la prochaine ouverture. Côté pilote, le planning prend toute la largeur.
- **Profil refait** : heures de vol et heures de contrôle séparées, avec le titre actuel et le prochain à atteindre.
- **Signalements refaits** : qui a signalé qui, le motif et l'état se lisent d'un coup d'œil, avec deux onglets, « À traiter » et « Traités ». « Clôturer » est remplacé par « Accepter » (motif facultatif) et « Refuser » (motif obligatoire) : le motif s'affiche dans « Traités ».
- **Choix du rôle** : page plus claire, avec les rôles du membre.
- **Notifications des signalements** : dès l'envoi, l'auteur est prévenu que son signalement est à traiter, et la personne visée qu'elle en a reçu un, pour quelle raison, et qu'il est en cours de traitement. Une fois traité, chacun reçoit une nouvelle notification avec le résultat, accepté ou refusé. Le motif n'y figure qu'en cas de refus.
- **Version anglaise complétée** : formations, signalements, notifications et messages d'erreur qui restaient en français.
- **« Pause ATC » plus clair** : le texte devient « Mis en pause par l'ATC » et n'apparaît plus par erreur quand un avion attend au point d'attente.
- **iPhone, haut de l'écran** : plus rien ne passe sous l'heure et l'encoche, donc plus de flou sur la barre du haut, la connexion et le choix du rôle. Ceux qui ont déjà l'icône sur leur écran d'accueil doivent la supprimer puis la remettre pour avoir le nouveau nom, le nouveau logo et le haut d'écran définitif.
- **Hauteur du haut sur téléphone** : la barre du haut est plus fine, l'espace sous l'heure est réduit sur toutes les pages, et la bande sombre se fond dans la page au lieu de s'arrêter net. Avec une icône ajoutée avant la version 2.0, l'iPhone floute encore un peu sous l'heure : le site laisse cette zone vide, et il faut supprimer puis remettre l'icône pour gagner le reste.
- **« Quitter ? » sur téléphone et tablette** : la confirmation de déconnexion reste dans la barre du haut (elle prend la place de la cloche pendant 4 secondes), au lieu de sortir de l'écran. La fenêtre des notifications ne dépasse plus sur les petits téléphones, et « Soutenir » ne recouvre plus la recherche quand l'iPhone est couché.
- **Téléphone** : les cases de date et d'heure ne se chevauchent plus, les messages s'affichent au-dessus du menu du bas au lieu de le cacher, et il y a moins de vide sous ce menu.
- **Page « Activité »** : c'est l'ancien « Suivi des membres », renommé et réorganisé. Pilotes ou ATC en haut, puis cinq onglets : À traiter, Membres, Absences, Réglages, Historique. Elle s'ouvre sur ce qui attend une réponse. Les membres se filtrent par état et se cherchent par nom, et les actions s'ouvrent avec « Gérer ».
- **Administration réorganisée** : un menu par rubrique (Membres, Vols, Avis, Compagnies, Logs, Sécurité, Créateur), une recherche pour les membres et les vols, le nombre d'avis en attente, et des logs rangés par jour.
- **Historique des vols** : page refaite, avec un bloc par jour et le trajet dessiné (départ, durée réelle, arrivée, heures UTC). Elle est maintenant ouverte aux pilotes, avec un bouton « Mes vols ». Chaque vol peut être revu en replay.
- **Suspendre plusieurs membres d'un coup** : dans Administration, cocher les membres, choisir 24 h, 7 jours, 30 jours ou un nombre de jours, avec un motif. La suspension peut aussi être levée d'un coup. Le Créateur n'est jamais touché, et seul le Créateur peut suspendre un administrateur.
- **Menu** : « Signalements » est placé juste avant « Profil », et s'appelle « Signalement » sur téléphone.
- **Formation Pilote et Formation ATC refaites** : un radar vide et totalement séparé du vrai. On n'y voit aucun vrai vol ni aucune vraie fréquence, et personne d'autre ne voit ce qu'on y fait. Rien n'est envoyé sur Discord ni compté. Tout s'efface quand on quitte la formation ou qu'on se déconnecte.
- **Vol fictif rapide** (en formation) : un vol créé en quelques secondes sans SimBrief, au poste de stationnement ou déjà en arrivée. Jusqu'à 6 vols en même temps. L'import SimBrief reste possible.
- **Fréquences fictives** (en formation, côté pilote et côté ATC) : elles s'affichent sur la carte comme les vraies, pour montrer un vol non contrôlé puis contrôlé.
- **Côté pilote / Côté ATC** (en formation) : un bouton passe d'un point de vue à l'autre en gardant les mêmes vols et les mêmes fréquences. Côté ATC, le bouton « Réponse du pilote » joue la réponse sans attendre 1 minute. 
- **Pas de formation sur téléphone** : la Formation Pilote et la Formation ATC se font sur ordinateur ou tablette, administrateurs compris. Sur téléphone, elles sont affichées avec un cadenas et l'explication.
- **Deux rôles Instructeur** : le rôle Discord « Instructeur ATC » ouvre la Formation ATC, et « Instructeur Pilote » ouvre la Formation Pilote. Avant, un seul rôle était possible et il fallait le régler sur l'hébergement, d'où des instructeurs sans accès. Les administrateurs gardent les deux. Chaque rôle a son badge. L'identifiant du rôle « Instructeur Pilote » a été corrigé.
- **Rôles manquants après une mise à jour** : quand le site apprend un nouveau rôle Discord, tous les membres qui l'ont déjà le reçoivent au redémarrage. Avant, il fallait que chacun revienne sur le site, et les listes montraient d'anciens rôles.
- **Bouton « Resynchroniser »** (Administration) : il affiche les rôles lus sur Discord, et une erreur claire si le jeton du bot est refusé. Avant, il disait que tout allait bien même sans réponse de Discord.
- **Bloc-notes** pour les pilotes et les ATC : un bouton dans la barre du haut ouvre une petite fenêtre qu'on déplace et qu'on agrandit sur ordinateur (sous la barre du haut sur téléphone). Jusqu'à 20 pages qu'on peut renommer d'un clic sur l'onglet, enregistrées toutes seules sur le compte et retrouvées sur tous les appareils. Côté pilote, un bouton ajoute une fiche de clairance à remplir. Personne d'autre ne peut lire ces notes sur le site.
- **Téléphone** : l'heure en haut s'affiche sans les secondes sur les petits écrans.
- **Page de connexion** : « Version 2.0 » s'affiche dans le même cadre bleu que dans la barre du haut. Le troisième encadré présente les formations, et le bas de page est dessiné comme un strip de contrôleur (communauté, simulateur, plateformes, confidentialité). « Soutenir » est en haut à droite, et la page est plus courte.
- **Page de connexion sur téléphone** : plus compacte. Le bas de page tient sur deux lignes, le radar est centré sur le logo, et « Soutenir » et la langue sont de chaque côté. Le trait de couleur à gauche du bandeau du bas est enlevé partout.
- **Haut de l'écran sur iPhone (site ouvert depuis l'écran d'accueil)** : depuis iOS 26, l'iPhone floute le haut des applis web, jusqu'à 43 points sous l'heure. Une vraie barre pleine tient maintenant le bord du haut, ce qui évite le flou sur une icône récente. Une icône ajoutée avant la 2.0 garde son ancien réglage : tout y commence sous la zone floue. Il suffit de supprimer cette icône et de la remettre pour gagner la place. Bas de la page de connexion corrigé sur les téléphones pliables ouverts.
- **Bloc-notes bloqué sur « Chargement… »** : fermé sans rien écrire dedans, il ne se rouvrait plus avant de recharger la page. Corrigé.
- **Remarque des strips bien visible** : elle s'affiche dans un encadré jaune, en haut du strip, juste sous le vol.
- **Avis plus utiles** : le commentaire est obligatoire (20 caractères au minimum), avec un petit mot qui rappelle qu'un avis sert à conseiller et à faire progresser, et un exemple selon qu'on note un pilote ou un contrôleur.
- **Notification quand on reçoit un avis** : dès que l'avis est publié, la personne est prévenue dans la cloche (et par un message à l'écran si elle est sur le site), avec la note et le commentaire. Un clic ouvre ses avis.
- **Badges** : 19 badges à gagner, affichés sur le profil (12 pour les pilotes, 5 pour les contrôleurs, 2 pour tout le monde). Ceux qui sont gagnés sont allumés avec leur date, les autres montrent la progression. Les vols et les heures d'avant la 2.0 comptent. Un badge gagné reste acquis. Les vols de formation ne comptent pas.
- **Animation quand on gagne un badge** : une petite carte avec des confettis apparaît quelques secondes en bas de l'écran, sans bloquer le vol ni le contrôle. Le badge est aussi annoncé dans la cloche.

- **Boutique dans le menu** : elle a sa propre entrée. Le bouton qui était sur le profil est retiré.
- **Profil** : les rôles sont bien rangés sur une ligne sous le nom, sans déborder sur la bannière.
- **Menu du téléphone** : les pages les plus utilisées restent en bas, les autres sont sous le bouton « Plus ».

## Page « Nouveau vol »

- **Refaite dans le style du site**, en étapes numérotées : pour qui on vole et avec quel avion (si on est dans une compagnie), le plan SimBrief, puis le poste de stationnement. Chaque étape faite est cochée.
- **Le plan importé est dessiné** comme les vols du radar : départ, durée, arrivée, pistes, niveau, distance et route.
- **Carte** : trois vues, « Trajet », aéroport de départ et aéroport d'arrivée. On peut toucher son poste sur la carte au lieu d'écrire son numéro.
- **Le bouton dit ce qui manque** (« Choisissez votre poste de départ ») ; un poste inconnu ne peut plus être envoyé.
- **Choix d'un poste sur la carte** (aussi pendant un vol) : c'est toujours le poste touché qui est choisi. Avant, c'était parfois le voisin.

## Replay des vols

- **Nouveau lecteur** : la carte, une barre de lecture dessous (comme une vidéo) et la liste des actions à côté. À l'ouverture, on voit tout le vol. « Lecture » lance le suivi de l'avion ; la carte se rapproche toute seule au sol et s'éloigne en croisière.
- **Tracé refait** : il suit les vrais taxiways, passe au-dessus des pistes, arrondit les virages, et la partie déjà volée est en bleu. Quand l'avion a été déplacé à la main, un pointillé fin le montre.
- **Roulage à l'arrivée corrigé** : quand le pilote clique seulement son poste, le roulage part maintenant de la sortie de piste et suit les taxiways. Avant, l'avion sautait près du poste et le replay montrait un trait direct depuis la piste.
- **Liste des actions stable** : elle a son propre cadre et ne fait plus bouger la page. Quand on la fait défiler à la main, elle ne bouge plus ; un bouton ramène à l'action en cours. « Principales » cache les passages de points, « Toutes » montre tout.
- **Enregistrement plus précis** au sol, au départ, à l'approche et dans les virages, pour les vols faits à partir de la 2.0.

## Compagnies virtuelles

- **Création par les administrateurs** : le Créateur et les administrateurs créent les compagnies (nom, code de vol à 3 lettres, couleur, logo importé), puis nomment le CEO parmi les membres qui ont le rôle CEO sur Discord. Ils peuvent changer de CEO, le retirer, ou fermer la compagnie.
- **Page d'administration** : Administration › Compagnies montre toutes les compagnies (CEO, pilotes, avions, caisse, heures), et chacune s'ouvre pour la gérer. Les crédits à part : voir « Qui gère les crédits ».
- **Vraies compagnies** : en tapant « easyJet », le nom, le code, la couleur et la vraie flotte se remplissent seuls (143 compagnies connues). Tout reste modifiable, et une compagnie inventée se remplit à la main.
- **Le recrutement reste sur Discord** : ensuite, le CEO choisit le pilote dans la liste et l'ajoute. Le pilote reçoit une notification. Un pilote est dans une seule compagnie à la fois.
- **Suivi des pilotes** : heures et vols faits pour la compagnie, activité des 30 derniers jours, dernier vol, ancienneté.
- **Flotte** : le CEO achète les avions (modèle et immatriculation). Un avion ne peut faire qu'un vol à la fois.
- **Vol compagnie ou vol perso** : le pilote choisit d'abord un avion de la flotte, puis importe son plan SimBrief. Si le plan est fait pour un autre modèle, il est refusé. L'addon ne compte pas (Fenix, iniBuilds, PMDG…), mais un A320 n'est pas un A320neo.
- **Compagnie affichée** sur le profil du pilote et sur la fiche du vol.
- **Rôle CEO** : reconnu tout seul grâce au rôle Discord `1558878443041722368`.
- **Caisse de la compagnie** (monnaie fictive, les « crédits ») : 50 000 crédits au départ, puis chaque vol terminé rapporte de l'argent selon le temps passé **avec un contrôleur** et la taille de l'avion (900 à 9 600 crédits par heure contrôlée). Un vol sans contrôleur ne rapporte rien, même très long. L'onglet « Argent » explique tout cela au CEO. Le CEO voit tout dans l'onglet « Argent ».
- **Seulement les avions de sa vraie flotte** : easyJet ne peut pas acheter de 737. La liste autorisée se règle par compagnie, côté administrateurs.
- **Achat et vente d'avions** : 8 000 (léger), 25 000 (régional), 50 000 (A320, 737…), 120 000 (A330, 777…), 200 000 (A380, 747…). La revente rend la moitié du prix.
- **Grades et salaires** : Élève, Copilote (10 h dans la compagnie), Commandant (50 h). Le CEO règle le salaire de chaque grade, entre 150 et 900 crédits par heure contrôlée. Un salaire ne dépasse jamais 60 % de ce que rapporte le vol. Il est versé quand le pilote touche « Terminer le vol ».
- **Primes** : le CEO peut récompenser un pilote, avec un motif, dans la limite de 2 000 crédits par pilote et par mois. Il ne peut pas se donner de prime à lui-même.
- **Boutique des membres** : écussons, couleurs du nom, cadres de photo et bannières, à essayer avant d'acheter (détail dans « Nouvelle boutique »). Ils se voient sur le profil, dans le classement, dans la compagnie et aux événements.
- **Crédits des badges** : certains badges rapportent des crédits, une seule fois (100 à 1 200 pour un membre, 2 000 à 20 000 pour la caisse de la compagnie). Pour les badges liés aux vols, seuls les vols terminés avec un contrôleur comptent pour ces crédits.
- **« Terminer le vol » uniquement au parking d'arrivée** : après un décollage interrompu et un retour au poste de départ, on peut repartir en vol ou annuler le vol, plus le terminer.
- **Réglages des crédits (créateur seulement)** : page Administration → Créateur → « Régler les crédits ». Gain par heure contrôlée et prix de chaque taille d'avion, revente, caisse d'une nouvelle compagnie, heures des grades, salaires de départ, salaire minimum et maximum, part maximum du pilote, plafond des primes, crédits des badges et prix de la boutique. Les montants cités dans cette page sont ceux du départ. Un changement compte pour la suite : les vols, avions et badges déjà payés ne bougent pas. Chaque changement est noté dans les Logs. Les protections contre la triche ne se règlent pas ici.
- **Contre la triche** : aucun crédit pour un vol annulé, pas terminé, revenu au poste ou « sauté » (moins de la moitié du temps de vol prévu). Rien ne compte à la porte, vol suspendu, avion figé ou en pause. L'attente au sol compte 20 minutes au plus par vol, les tours d'attente 30 minutes au plus. Personne ne peut se contrôler soi-même. Un vol n'est payé qu'une fois. Depuis le 31 décembre, un vol non contrôlé ne compte plus nulle part (voir « Seuls les vols contrôlés comptent »).
- **Badges de compagnie** : 8 badges gagnés par la compagnie entière, et 6 badges pour ses pilotes.

## Événements

- **Nouvelle page « Événements »** dans le menu : les soirées à venir et les soirées passées, avec la date, l'heure UTC et l'heure chez soi, les aéroports, une image et une description.
- **Inscriptions** : on s'inscrit comme pilote, ou on prend une position de contrôle (approche, tour ou sol de chaque aéroport). Une position n'a qu'un seul contrôleur, et les niveaux ATC s'appliquent. On peut changer d'avis ou se désinscrire jusqu'à la fin.
- **Positions au choix** : à la création, on choisit pour chaque aéroport les positions ouvertes (approche, tour, sol, ou aucune), et une ligne « Tous » règle tous les aéroports d'un coup. Le choix reste modifiable, sauf pour une position déjà prise. 12 aéroports au plus (6 avant).
- **Création** par le Créateur, les administrateurs, le Responsable ATC et le Responsable Pilotes. Ils peuvent modifier, annuler, ou retirer un inscrit.
- **Cloche** : tout le monde est prévenu d'un nouvel événement ; les inscrits le sont aussi d'un changement d'horaire, d'une annulation, et une heure avant le début.
- Les événements n'existent pas en formation, et rien n'est envoyé au bot Discord.

## Heures et niveaux

- **Heures ATC** : une session compte en entier, de l'ouverture à la fermeture, si elle a contrôlé au moins un vol. Voir « La même règle pour les ATC » à la fin.
- **Heures de vol** : comptées seulement quand le pilote touche « Terminer le vol ». Un rappel s'affiche à l'arrivée au parking.
- **Niveaux ATC** : Débutant (petits et moyens aéroports), Confirmé (grands aéroports : 15 vols contrôlés, 8 sessions et 3/5 de moyenne), Expert (centres : 50 vols contrôlés, 25 sessions et 4/5 de moyenne). La note compte à partir de 3 avis. Un débutant peut ouvrir la tour ou le sol d'un grand aéroport si un Confirmé ou un Expert tient l'approche.
- **Sessions** : une session compte quand la fréquence reste ouverte au moins 1 heure, avec au moins un vol contrôlé. Une coupure suivie d'une reprise reste la même session. Les sessions d'avant sont retrouvées une fois dans le journal, au premier démarrage.
- **Baisse de niveau sans pratique** : sans session pendant 45 jours, un contrôleur descend d'un niveau ; après 90 jours, il redevient Débutant. Il est prévenu dans la cloche 7 jours avant. Il remonte d'un niveau toutes les 3 sessions. Une absence acceptée protège l'accès, pas le niveau. Un niveau fixé à la main ne baisse pas. Les deux délais se changent dans Activité → ATC → Réglages.
- **Un cadenas explique pourquoi** une position est refusée et ce qu'il manque. Même règle pour les pré-ouvertures et le planning. La formation reste libre.
- **Réglages des niveaux** dans Activité › ATC › Réglages, pour les administrateurs et le Responsable ATC : nombre de vols, nombre de sessions, note de chaque niveau, liste des 209 grands aéroports, niveau d'un membre fixé à la main.
- Le titre d'heures « Contrôleur confirmé » s'appelle maintenant « Contrôleur régulier », pour ne pas le confondre avec le niveau Confirmé.

## Vérification générale avant publication

- **Téléphone** : le classement (« Pas encore classés »), la page d'un événement et d'autres listes ne dépassent plus sur le côté.
- **Planning ATC** : chaque ouverture affiche son horaire en grand (UTC), la même heure « chez vous » en dessous et sa durée ; la frise horaire est retirée.
- **Tablette** : planning ATC, historique des vols et page d'une compagnie mieux rangés sur iPad, debout et couché.
- **Annonce d'un événement à l'arrivée sur le site** : bonne icône, et un clic ouvre l'événement.
- **Page interdite ou introuvable** : le message s'affiche tout de suite, au lieu d'attendre plusieurs secondes.
- **Anglais** : derniers mots traduits (replays, historique d'un vol, absences, avions des compagnies).
- **Confidentialité** : la page parle des compagnies, des crédits, des événements et du bloc-notes. Quand un compte est supprimé, son nom disparaît aussi des comptes de la compagnie ; la remise à zéro du site efface aussi les blocs-notes.

## Audit complet (sécurité, bugs, affichage)

**Sécurité et triche**
- **Fréquences** : deux contrôleurs ne peuvent plus ouvrir la même position à la même seconde, ni un seul en ouvrir plusieurs en cliquant très vite.
- **Création d'un vol** : un double clic ne crée plus deux vols.
- **Membre suspendu, bloqué ou supprimé** : sa fréquence se ferme, son vol est annulé et ses pré-ouvertures sont libérées tout de suite. Avant, ils restaient en place. À la suppression, ses autres données (absences, planning à venir) sont aussi effacées.
- **Signalements et avis** : un responsable ne peut plus traiter un signalement ou un avis qui le concerne ou qu'il a écrit (sauf le Créateur). Deux personnes ne peuvent plus traiter le même. Pas deux signalements identiques ouverts, 10 par heure au maximum.
- **Noms** : les caractères invisibles sont retirés, pour empêcher de copier le nom d'un autre.
- **Bibliothèques** : deux bibliothèques du site mises à jour ; plus aucune alerte connue côté site.

**Bugs**
- **Annonce du Créateur envoyée depuis la formation** : elle ne partait pas ; elle part.
- **Roulage à l'arrivée** : le tracé n'est plus refusé quand le poste est juste à côté du point cliqué.
- **Logos des compagnies** : gardés en mémoire par le navigateur, au lieu d'être retéléchargés à chaque page.

**Affichage**
- **iPhone couché** : le menu et les pages ne passent plus sous l'encoche.
- **Page Aéroports sur téléphone** : la carte en haut et la liste en dessous (la carte était écrasée).
- **Bouton Replay** : plus grand au doigt.

## Partenaire

- **Bandeau M-Heberge** : une ligne fine en haut du radar, qui ouvre https://m-heberge.com dans un nouvel onglet. Une croix la cache jusqu'à la prochaine visite. Absent en formation. Ses couleurs suivent le thème du site (Noël, Halloween, Pâques).
- **Rôle Partenaire** : le rôle Discord Partenaire affiche un badge « Partenaire » sur le profil et dans les listes. Il ne donne aucun droit.

## Nouveau nom

- SkyCommunity Radar devient **SkyRadar**, en un seul mot, sur le site comme pour l'application installée.
- Le numéro de version est affiché dans la barre du haut, sur la page de connexion et dans le profil.

## Mise à jour de la 2.0 : vos retours (28 décembre 2026)

Le site reste en « Version 2.0 ».

**Au sol**
- **Repoussage** : un pilote qui a aussi le rôle administrateur recevait « Indiquez l'orientation de l'avion », alors que le contrôleur l'avait déjà donnée. Corrigé : tout le monde a le même bouton.
- **Flèche de repoussage** : redessinée, identique sur tous les téléphones et ordinateurs. Elle montre où l'avion s'arrête et vers où pointe son nez, sans se cacher sous l'avion.
- **Noms du roulage au départ** : plus de voie écrite deux fois (« Echo, Echo ») ni de voie oubliée (Delta à Brest). Corrigé aussi à Paris-CDG, Toulouse, Biarritz et Montpellier.
- **Roulage à l'arrivée** : dès que la sortie de piste et le poste sont choisis, il s'enregistre tout seul. « Enregistrer » ne sert plus que pour une modification.

**Pilotes**
- **Boutons plus clairs** : « Confirmer le repoussage », « Confirmer le début du roulage »… avec en dessous ce que le contrôleur a donné (« Nez vers le sud », « Vers le point d'attente E »).
- **Vol oublié au départ** : après 1 heure sans aucune action (au poste, arrêté au roulage ou au point d'attente), le vol est annulé tout seul et le pilote est prévenu dans la cloche. Dans les 15 dernières minutes, il peut dire « Je suis toujours là ».
- **Pilote qui ne réagit pas** : le contrôleur peut confirmer à sa place après 1 minute au lieu de 2.
- **Alerte quand une étape attend le pilote** : un son discret, un grand bandeau en bas de toutes les pages et le titre de l'onglet (« ⚠️ À confirmer »). Au départ : repoussage, roulage, point d'attente, piste. À l'arrivée : roulage au poste, « Choisir mon poste » sans contrôleur, puis « Terminer le vol ». Rappel plus marqué après 30 secondes. Sans contrôleur, au point d'attente et sur la piste, c'est un simple rappel qui insiste moins.
- **Un seul clic** pour confirmer ce que le contrôleur a donné (repoussage, roulage, alignement, décollage, roulage à l'arrivée), au lieu de deux.
- **Réglage du son** : volume, couper, « Tester le son », dans le profil (« Préférences ») et à la création du vol. La page doit rester ouverte, même derrière le simulateur. Pas de son sur un téléphone verrouillé.

**Contrôleurs**
- **Au point d'attente, c'est l'ATC qui choisit** : « S'aligner et maintenir », « S'aligner et décoller », et quand l'avion n'entre pas au début de la piste, « Remonter la piste et maintenir » ou « Remonter la piste et décoller ». Le pilote ne voit que ce choix et confirme quand il commence. S'il maintient sur la piste, l'ATC a ensuite « Autoriser le décollage », qu'il peut annuler tant que le pilote n'a pas confirmé. Sans réponse après 1 minute, l'ATC peut confirmer à sa place. Sans contrôleur, le pilote choisit comme avant.
- **Fréquence qui se fermait toute seule** : le site croyait l'ATC déconnecté dès que la page du radar était cachée (simulateur en plein écran, autre onglet, fenêtre réduite) ou qu'une autre page du site était ouverte (planning, historique…) pendant 10 minutes. Toutes les pages envoient maintenant un signe de présence, même cachées. Si la connexion est vraiment perdue, l'ATC voit un message qui l'explique. Un redémarrage du site ne ferme plus les fréquences.
- **Fréquence fermée pour inactivité** : quand elle se ferme ainsi avant le temps minimum et que l'ATC ne rouvre pas la même dans les 15 minutes, un signalement automatique part au Responsable ATC. Il s'appelle « Fréquence fermée pour inactivité », pour ne pas le confondre avec une fermeture volontaire. L'ATC voit avant l'heure limite pour rouvrir. S'il revient à temps, son temps continue et rien n'est envoyé. Une panne du site ne compte pas, et les administrateurs ne sont pas concernés.
- **Strips** : rangés comme de vrais strips (cases, bord rouge au départ, bleu à l'arrivée, jaune en transit), aux couleurs sombres du site, avec les mêmes informations.
- **Filtre Tous / Départs / Arrivées / Transit** : un départ disparaît du filtre quand il quitte la zone du contrôleur ; un transit n'apparaît que pendant qu'il est dans la zone. Un centre voit son secteur.

**Radar**
- **Codes d'aéroport** : ils ne clignotent plus et ne sautent plus de place pendant un zoom. Un seul code par aéroport : le deuxième, au bout de la route, disparaît quand une fréquence y est ouverte.
- **Vols actifs** : cartes redessinées, couleur de l'étape sur le bord, codes des aéroports plus grands.
- **Bouton Replay** : il est maintenant aussi dans la fiche du vol à droite du radar, où il manquait.
- **Replays ouverts à tous** : chaque membre connecté peut revoir le replay de n'importe quel vol, depuis la fiche du vol, l'historique ou le profil d'un membre (sa liste de vols y est maintenant visible par tous). Avant, c'était réservé au pilote du vol, aux responsables et aux administrateurs.
- **Retour depuis un replay** : on revient sur le radar, avec la fiche du vol à droite et sa route sur la carte.
- **Bannières de profil redessinées** : les sept bannières de la boutique sont maintenant de vraies images faites pour SkyRadar (mer de nuages, crêtes au couchant, écran radar avec ses avions, Voie lactée, piste éclairée, aurore sur un lac, lignes d'or). Elles s'affichent plus grandes sur le profil et dans la boutique. Mêmes noms, mêmes prix : ceux qui en ont déjà acheté une reçoivent la nouvelle version. Source des dessins : `frontend/tools/bannieres`.
- **Haut de la fiche d'un vol** : le nom du pilote reste sur une ligne, et « Non contrôlé » (ou la fréquence qui contrôle) est aligné sous l'état du vol, comme dans la liste des vols actifs.
- **Planning ATC dans l'ordre APP → TWR → GND** : on ne s'inscrit à la tour que si l'approche est déjà au planning, et au sol que si l'approche et la tour y sont, avec d'autres contrôleurs. Sinon le site propose la position qui manque.
- **Planning : passage automatique** : quand une position est retirée du planning ou change d'heure, le contrôleur juste en dessous prend sa place avec les mêmes heures, et ainsi de suite. Il est prévenu dans la cloche du site et en message privé Discord. S'il ne peut pas (niveau insuffisant, position déjà prise), rien ne bouge et il est prévenu aussi.
- **Pré-ouverture du Créateur** : pas de délai d'une heure pour lui seul, pour faire des essais. Tous les autres rôles gardent la règle.
- **Carte dans Safari** : les avions et les noms des aéroports ouverts sont redessinés à la fin de chaque zoom, pour qu'ils ne disparaissent plus quand on laisse la carte immobile.
- **Pré-ouverture : la fréquence s'ouvre toute seule** à l'heure annoncée, sur le radar et sur Discord, comme avec le bouton « Ouvrir ». Si ce n'est pas possible (approche encore fermée, contrôleur en vol…), le site réessaie pendant 30 minutes et affiche la raison. Le contrôleur est prévenu avec un son. S'il n'est pas là, la fréquence se ferme après 10 minutes, sans heures comptées. Une demande d'annulation en attente bloque l'ouverture.
- **Au point d'attente sans contrôleur** : le pilote a les quatre mêmes choix qu'avec un contrôleur : s'aligner et maintenir, s'aligner et décoller, remonter la piste et maintenir, remonter la piste et décoller. La remontée n'est proposée que si elle est utile.
- **Avion replacé par le contrôleur : le pilote donne son accord** : le contrôleur propose une position, l'avion continue normalement. Le pilote voit un avion fantôme sur la carte, avec une alerte sonore, et accepte ou refuse. Sans réponse après 1 minute, le contrôleur peut forcer : jamais automatique, noté dans l'historique, et le pilote peut encore signaler une mauvaise position. Après un refus, il ne peut pas forcer. Les ordres (direct, vecteur, attente, pause) restent immédiats.
- **Bandeau « Installer »** : le radar propose lui-même d'installer l'application, sur ordinateur, tablette et téléphone, avec une croix pour le cacher un mois. Celui de Safari ne revient pas une fois fermé, et un site ne peut pas l'afficher. Chrome et Edge ouvrent directement leur fenêtre d'installation ; sur Safari, on voit où cliquer. L'installation reste aussi dans le profil.
- **Espace vide en bas de la page (Safari sur Mac)** : quand on fermait le bandeau « installer l'application » de Safari, la page gardait son ancienne hauteur. Sur ordinateur, elle est maintenant accrochée aux bords de la fenêtre.
- **Champs de recherche** : plus de texte coupé dans l'historique, dans la barre du haut sur tablette ni pour la fréquence du planning.
- **Vol terminé** : le bloc « Phase du vol » dit qu'il n'y a plus d'étape à confirmer, au lieu de rester vide, et la barre affiche 100 % au lieu de 0 %.

## Contrôle en vol : plafonds, transferts et directs (29 décembre 2026)

- **Plafond des approches** : le niveau maximum est écrit sous le nom de l'approche sur la carte (par exemple « FL 145 » à Marseille). Un seul chiffre par approche. En dessous, l'avion est avec l'approche ; au-dessus, avec le centre s'il est ouvert, sinon il n'est plus contrôlé. Les niveaux viennent de VATGlasses ; quand il n'y en a pas, c'est FL 195.
- **Page « Plafonds » (administrateurs)** : chercher une approche, changer son niveau ou revenir à celui d'origine.
- **Transfert par le contrôleur** : à la limite de la zone, le contrôleur est prévenu et choisit « Transférer » (au centre, ou à l'approche suivante), « Libérer sur UNICOM » s'il n'y a personne, ou « Garder » (nouveau rappel 5 minutes plus tard). S'il ne fait rien, le transfert se fait seul après 3 minutes. C'est pareil en descente, et d'une approche à une autre. Le pilote n'a rien à cliquer.
- **Entrée dans une approche : le pilote confirme son altitude** : l'altitude du radar est celle du plan, pas celle du simulateur. Quand le radar place l'avion dans une approche et sous son plafond, le pilote reçoit une question avec un son : « Êtes-vous au FL 145 ou en dessous ? ». « Oui » : il passe tout de suite avec l'approche. « Non, plus haut » : il reste avec son contrôleur, à qui le site propose le centre, ou UNICOM si le centre est fermé ; le pilote garde un bouton « J'y suis » à cliquer quand il descend, et la question revient après 2 minutes, puis toutes les 5 minutes. Sans aucune réponse, le passage se fait seul après 3 minutes ; après un « non », il n'est jamais forcé vers l'approche. Valable pour les arrivées, les transits, les approches collées, et en venant d'un centre ou d'un espace non contrôlé. Au décollage, pas de question.
- **Toutes les sorties possibles pour le contrôleur** : approche voisine directement (sans passer par le centre), centre, UNICOM, contrôleur précédent si l'avion est arrivé trop tôt, ou n'importe quelle autre approche ou centre ouvert. Ce qu'un contrôleur décide passe toujours avant le radar.
- **Personne ne reste bloqué** : un vol que personne ne contrôle peut être pris par l'approche ou le centre où il se trouve (« Prendre le vol »), et son pilote peut rejoindre une approche depuis sa fiche (« Rejoindre une approche »). Si un contrôleur ferme, le suivant est proposé. À l'atterrissage, le vol revient toujours à l'aéroport d'arrivée.
- **Directs et TOD** : un contrôleur ne peut plus donner un direct vers un point situé après le TOD tant que l'avion ne l'a pas passé. Le site le refuse et indique jusqu'où aller. S'il ne reste aucun point avant le TOD, le premier point suivant reste possible et le TOD est gardé sur le trajet. Un hold reste possible partout.
- **Bug corrigé, descente avant le TOD** : certains plans SimBrief donnaient des altitudes de descente bien avant le TOD. L'avion garde maintenant son niveau jusqu'au TOD. Valable pour les vols importés après la mise à jour.
- **Bug corrigé, TOC et TOD qui disparaissaient** : ils restent sur la carte, même après un direct ou quand l'avion est dessus.
- **Page « Fréquences » (administrateurs)** : corriger le numéro d'une fréquence (approche, tour, sol ou centre), ou revenir au numéro d'origine. Il sert dès la prochaine ouverture. Le planning et les pré-ouvertures qui avaient l'ancien numéro suivent ; une fréquence déjà ouverte garde le sien. La liaison avec le bot ne change pas.

## Alertes sonores du pilote et appel par l'ATC (29 décembre 2026)

- **Chaque consigne de l'ATC sonne** : cap, niveau et vitesse, direct, hold, piste changée, poste changé, code transpondeur, arrêt ou reprise du roulage, nouveau roulage, remise de gaz, décollage interrompu, vol suspendu. Le pilote voit la consigne sur toutes les pages et clique « Bien reçu ». Plusieurs consignes à la suite sont regroupées. Le contrôleur voit « En attente » ou « Bien reçu » dans la fiche du vol.
- **Changement de fréquence** : à chaque nouveau contrôleur (ou retour sur UNICOM), une alerte sonore donne la fréquence à contacter.
- **Avion replacé par l'ATC** : une position proposée sonnait déjà. Un avion déjà déplacé (position forcée, ou déplacé par un administrateur) sonne maintenant aussi, sur toutes les pages et plus seulement sur le radar.
- **Appeler le pilote** : si le pilote ne répond plus, le contrôleur envoie une alerte rouge, plus forte, qui se répète jusqu'à « J'arrive ». Il voit si l'alerte est arrivée, si le son est coupé chez le pilote, ou si sa page semble fermée. Un nouvel appel est possible après 30 secondes.
- **Limite** : la page SkyRadar doit rester ouverte chez le pilote, même derrière le simulateur. Un son coupé par le pilote reste coupé.

## Absences (29 décembre 2026)

- **Texte plus simple dans le profil** : même bouton, même message et même explication pour toutes les demandes d'absence. Les règles de traitement ne sont affichées qu'aux responsables et aux administrateurs, dans Activité → Absences.

## Roulage et bâtiments (30 décembre 2026)

- **Le roulage ne traverse plus le terminal** : à certains postes (Francfort B23, plusieurs portes de Paris-CDG, Nice, Londres, Lyon…), le tracé partait vers la voie la plus proche, même si elle était de l'autre côté du bâtiment. Le site tient maintenant compte des vrais bâtiments, au départ comme à l'arrivée. Les postes qui étaient déjà bien reliés ne changent pas.
- **Technique** : les contours des bâtiments viennent d'OpenStreetMap. Ils sont chargés une seule fois par aéroport, au premier roulage, et gardés dans la base (`ground_walls`). Rien à faire à l'installation. Si OpenStreetMap ne répond pas, le roulage marche quand même.
- **Limite** : quelques portes sont placées à l'intérieur du bâtiment sur OpenStreetMap ; leur tracé en traverse encore un petit bout.

## Vols contrôlés des ATC (30 décembre 2026)

- **Chaque ATC est jugé sur sa partie du vol**, pas sur ce que le pilote fait ensuite. Avant, un vol comptait seulement si le pilote touchait « Terminer le vol ».
- **Au départ** : le vol compte quand l'avion a décollé et quitté la zone de l'ATC.
- **En route** : il compte quand l'avion est entré dans la zone, puis en est sorti.
- **À l'arrivée** : il compte quand l'avion est au parking, même si le pilote ne termine pas le vol. Pour le pilote, rien ne change : sans « Terminer le vol », son vol ne compte pas.
- **Vol annulé avant la fin de cette partie** : il ne compte pas. Un avion vu seulement à la porte non plus.
- Les vols déjà comptés sont gardés. La règle vaut pour les profils, les badges et les niveaux ATC. Elle est expliquée dans les réglages des niveaux.

## Appel de l'ATC par le pilote (30 décembre 2026)

- **Le pilote peut appeler son contrôleur**, comme l'ATC peut déjà appeler le pilote. Dans la fiche du vol : « Appeler votre contrôleur », puis « Envoyer une alerte sonore ».
- **Côté ATC** : une alerte rouge sonne sur toutes les pages du site, même si la page est cachée derrière une autre. Elle sonne de nouveau jusqu'à « J'arrive ». Elle passe devant la fenêtre des avis.
- **Le pilote voit où en est son appel** : alerte reçue, son coupé chez l'ATC, page fermée, ou réponse donnée. Il doit attendre 30 secondes entre deux appels.
- Le réglage du volume est maintenant aussi dans le profil des ATC.

## Rappel de position toutes les 10 minutes (30 décembre 2026)

- **En vol, toutes les 10 minutes**, le pilote reçoit une alerte avec un son : « Votre avion est-il au bon endroit ? ». Elle donne la distance entre l'avion et un point de sa route.
- **Il répond « C'est bon, je suis bien là »**, ou il tape la vraie distance avant ou après le point, et l'avion est recalé. Il peut choisir un autre point de la route.
- **L'avion continue sa route** tant que le pilote n'a pas répondu. Sans réponse, la question revient 10 minutes plus tard. Un recalage fait entre-temps remet le compteur à zéro.
- **Pas de rappel** en vecteurs, dans un hold, dans les 15 derniers NM, en formation, ou quand le pilote n'a plus le droit de recaler. Les limites du recalage restent les mêmes.

## Signalement proposé après un avis (30 décembre 2026)

- **Quand un avis parle d'un vrai problème** (HRP, hors sujet, phraséologie, clairances ou procédures non respectées, roulage trop rapide, instructions dangereuses, comportement), le site propose un signalement juste après l'envoi de l'avis. Le motif et le texte sont déjà remplis.
- **Rien n'est envoyé tout seul** : la personne choisit « Envoyer le signalement » ou « Non, pas de signalement ».
- Rien n'est proposé pour un simple conseil, un avis à 5 étoiles, ou si la personne a déjà signalé ce membre pour ce vol.
- **Technique** : la détection se fait avec une liste de mots et de tournures (`lib/review_watch.py`), en français et en anglais. Elle peut manquer une phrase inhabituelle.
- Un ATC repassé en mode pilote peut maintenant signaler le pilote d'un vol qu'il a contrôlé.

## Aéroports, roulage, alignement et replays (30 décembre 2026)

- **Pistes et taxiways qui disparaissaient** (Paris-CDG, Lyon…) : une seule demande ratée suffisait à vider l'aéroport, sans message. Le site réessaie maintenant tout seul, l'indique sur la carte et garde les plans déjà chargés. La limite de demandes est comptée par membre, et non plus par adresse internet.
- **Liste des taxiways du roulage** : elle ne cite plus ceux que l'avion ne fait que croiser, et n'oublie plus ceux qu'il emprunte vraiment.
- **Point d'attente avec deux branches** (Lyon A3) : pour s'aligner directement, l'avion prend la branche qui tourne dans le sens du décollage. Pour remonter la piste, il prend l'autre. Dans les deux cas, on peut maintenir ou décoller. La règle vaut pour tous les aéroports.
- **Replays** : le tracé ne bouge plus quand on zoome ou dézoome pendant que l'avion vole. L'avion suivi reste au centre, et le zoom choisi est gardé.
- **Décollage et atterrissage dans l'axe** : sur beaucoup d'aéroports, les coordonnées de piste de notre fichier (OurAirports) ne tombaient pas sur la piste dessinée (Aix 57 m, Athènes 57 m, Singapour 54 m, Toronto 53 m, Ajaccio 48 m). Environ 12 200 pistes sur 13 380 ont été recalées sur OpenStreetMap. L'alignement se termine exactement sur l'axe, un avion qui décolle loin sur la piste ne recule plus, et le vrai début de piste est pris en compte quand le seuil est décalé (Nice).
- **Points d'attente : un seul par entrée de piste, toujours nommé** (tous les aéroports). Avant, le site montrait toutes les marques de la carte : plusieurs à la suite sur le même taxiway, d'autres au milieu des croisements, et certaines entrées n'en avaient aucune. Il suit maintenant chaque taxiway depuis la piste et garde la marque la plus proche ; une entrée sans marque reçoit son point à la distance réglementaire (90 m de l'axe pour une grande piste). Sans nom de taxiway sur la carte, le point porte le nom du seuil (`lib/holds.py`).
- **Choix du point d'attente** : seuls les points de la piste de départ du vol sont proposés. En dehors de ce choix, ils redeviennent de petits points discrets.
- **Noms des taxiways** : une fois au milieu d'un taxiway court, répété tous les 350 m sur un long, jamais sur une piste (`lib/taxiLabels.ts`). Les noms avec un tiret (« Z-6 », « M-24 » à Madrid) ne sont plus effacés.
- **Dessin des pistes** : les morceaux d'une même piste sont raccordés (plus d'encoche ni de trait au milieu), et la piste garde sa vraie largeur de très près : les taxiways ne débordent plus dessus.
- **Petite piste au milieu de Paris-CDG** : elle ne réapparaît plus quand on dézoome. Sur tous les aéroports, un morceau de piste sans numéro à côté de vraies pistes n'est plus dessiné ; les bouts des vraies pistes et les petits terrains restent (`lib/runwayPieces.ts`).
- **Paris-CDG, terminal 1** : un morceau du parking restait vert avec le thème Noël. Les parkings et terminaux suivent maintenant les couleurs du thème, comme le fond de carte.
- **Listes à choix** (points, motif, piste…) : la flèche n'est plus collée au bord droit, sur tout le site.

## Audit des détails : les 24 points corrigés (30 décembre 2026)

- **Replays, journal des vols** : quand un avion est déplacé, on lit de combien et par qui : « Avion déplacé · 5 NM en avant · par … », « 62 NM en arrière · recalé 12,5 NM avant FJR », « 350 m en avant » au sol. Une position proposée par l'ATC dit aussi la distance et la fréquence. Les anciens replays affichent une distance estimée (« environ 3,3 NM »). Un déplacement n'est plus lu comme une pointe de vitesse. Les noms techniques (« RW09L », « VIR09L ») ont disparu : on lit « piste 09L ».
- **Heures** : « 48 min », « 1 h 30 » au lieu de « 0,8 h ». Notes et points avec une virgule. En anglais, avec un point.
- **Fiche du vol** : en-tête plus court (les boutons d'action se voient sur un petit portable et sur téléphone), une seule ligne [Centrer sur l'avion] [Réduire], poste d'arrivée écrit en entier.
- **Alerte du pilote** : sur ordinateur, elle reste sur la carte et ne recouvre plus la fiche.
- **Notifications et badge** : le badge gagné s'affiche après la fermeture du panneau, plus en même temps.
- **Recherche** : par ville, en français ou en anglais (Paris, Londres, Cologne…), par aéroport, code OACI, vol ou pilote.
- **Carte** : villes en français (en anglais si le site est en anglais) ; le prochain point est toujours écrit ; les étiquettes évitent les bords et les boutons + et − ; roulage en vert clair, en route en bleu ; petite piste sans nom au milieu de Paris-CDG retirée. Sur téléphone, la carte s'ouvre sur son avion.
- **Altitudes** : arrondies à 100 ft, en FL au-dessus de 5 000 ft, partout pareil.
- **Textes** : plus de « (s) » ni de « Vous êtes à la place 1 », « facultatif » partout, titre de la page dans l'onglet du navigateur.
- **Replay** : le bouton « Retour » ramène à la page d'où l'on vient.
- **Administration** : si les données n'arrivent pas, un message et un bouton « Réessayer » remplacent la liste vide.
- **Page Aéroports** (adresse `/airports`, dans aucun menu) : refaite comme les autres pages, avec la recherche par ville.
- **Technique** : `lib/words.py`, `data/cities.json`, `GET /airports/search`, `lib/format.ts`, `lib/pageTitle.ts`. La liaison avec le bot n'a pas été modifiée.

## Classement : les étoiles sont celles des avis (30 décembre 2026)

- Les étoiles du classement comptaient les heures (une toutes les 10 h) et se confondaient avec celles des avis. Elles sont remplacées par les étoiles des avis, en doré, avec la moyenne et le nombre : « ★★★★★ 4,8 · 12 avis ». Une moyenne de 3,5 remplit trois étoiles et demie.
- Sans avis, on lit « Pas d'avis », au classement comme sur le profil. La petite note à droite, en double, est retirée.
- « Comment les points sont calculés » est réécrit ligne par ligne, avec une version pour les pilotes et une pour les ATC. Le calcul et les places ne changent pas.
- **Technique** : `components/Rating.tsx`. Le champ `stars` reste envoyé par le serveur, car le bot peut le lire.

## Crédits : paie des ATC, prime de classement, historique (30 décembre 2026)

- **Paie des ATC** : chaque heure avec au moins un avion sous contrôle est payée selon le niveau (Débutant 300, Confirmé 400, Expert 500 crédits), plus 25 crédits par vol contrôlé. Exemple : un ATC Confirmé, 2 h, 5 vols = 925 crédits.
- L'ATC voit sa session en cours dans l'onglet « Fréquences », puis un résumé à la fermeture : « 2 h de contrôle · 5 vols · +1 125 crédits ». Si la fréquence s'est fermée sans lui (connexion perdue, responsable), le résumé est dans la cloche.
- **Contre la triche** : rien pour une fréquence vide, pour son propre vol, pour un avion à la porte, en pause ou figé. Un avion au sol compte 20 minutes au maximum, pour chaque ATC. Plusieurs positions en même temps = l'heure payée une seule fois. Un vol donne ses 25 crédits quand la partie de l'ATC est finie, et un même pilote compte pour 3 vols au maximum par session.
- Une fréquence fermée par l'ATC avant son temps minimum n'est pas payée. Après une connexion perdue, rouvrir la même fréquence dans les 15 minutes garde tout. Une relève garde aussi ce qui est gagné. Un vol qui finit après la fermeture ajoute ses 25 crédits.
- **Prime de classement**, pour les pilotes et pour les ATC : chaque jour passé à une place rapporte 40 crédits (1re), 25 (2e) ou 15 (3e). Rien à partir de la 4e place. Le total de la semaine est payé le lundi. Un jour compte seulement si le membre a fait un vol contrôlé, ou contrôlé un vol, dans les 7 derniers jours : garder sa place sans rien faire ne rapporte rien.
- **Historique des crédits** : chaque membre a le sien dans la boutique (gains et achats, solde, total gagné, total dépensé). Les administrateurs voient celui de tout le monde dans Administration → Crédits, et les responsables dans Activité → Crédits, avec une recherche par membre et par type. Les achats faits avant cette version sont regroupés sur une seule ligne « Anciens achats ».
- **Réglages** : le Créateur change tous ces montants dans « Régler les crédits » (onglets « Paie des ATC » et « Classement »).
- La page Confidentialité dit que les administrateurs et les responsables peuvent voir l'historique des crédits.
- **Technique** : `lib/atc_pay.py`, `lib/rank_bonus.py` (collection `rank_days`), `lib/ledger.py`, `GET /atc/pay`, `/leaderboard/bonus`, `/shop/history`, `/admin/credits`. La liaison avec le bot n'a pas été modifiée.

## Nouvelle boutique (30 décembre 2026)

- **37 collections de 4 pièces assorties** (écusson, couleur du nom, cadre, bannière), soit 148 articles au lieu de 18. Dans chaque genre, l'or est toujours le plus cher.
- **22 collections permanentes**, en deux rayons, « Aviation » et « Ciels et paysages », de la plus simple à la plus prestigieuse : Ciel clair (2 200 crédits les 4 pièces), Brume (2 500), Crépuscule (2 900), Désert (3 400), Radar (4 000), Côté hublot (4 400), Grand large (4 900), Nuit étoilée (5 800), Escale de nuit (6 550), Sommets (7 400), Clair de lune (9 200), Métropole (11 500), Courte finale (12 950), Piste de nuit (14 400), Horizon artificiel (16 400), Poste de pilotage (18 500), Tour de contrôle (20 700), Orage (23 000), Réacteur (30 000), Routes du ciel (34 000), Aurore boréale (38 000), Première classe (69 000).
- **Les écussons** sont nouveaux : un petit blason à côté du nom.
- **Toutes les bannières sont redessinées**, « Première classe » comprise (fils d'or sur fond noir). Les pièces les plus chères sont animées sur le profil et dans la boutique (jamais dans les listes, ni pour ceux qui ont réduit les animations sur leur appareil).
- **Niveaux à débloquer** : les 9 premières collections et les saisons sont pour tous. Sommets, Clair de lune, Métropole, Courte finale, Piste de nuit, Horizon artificiel, Poste de pilotage, Tour de contrôle, Orage et les éditions limitées (sauf Anniversaire) demandent Pilote confirmé (10 h de vol) ou ATC Confirmé ; Réacteur, Routes du ciel, Aurore boréale et Première classe demandent Commandant (50 h de vol) ou ATC Expert. Un seul des deux côtés suffit. On peut essayer un article verrouillé, et ce qui a été acheté reste au membre même si son niveau baisse. Le Créateur choisit le niveau de chaque collection dans « Régler les crédits » → Boutique.
- **9 collections de saison** (Nouvel An, Saint-Valentin, Printemps, Pâques, Été, 14 Juillet, Automne, Halloween, Noël : 7 000 crédits les 4 pièces) et **6 éditions limitées** (Volcan, Éclipse, Orbite, Anniversaire, Comète, Banquise : 14 800). Tout est déjà prêt, rien n'est en vente tant que le Créateur ne l'a pas décidé.
- **Réglage du Créateur** : Administration → Créateur → « Boutique : saisons et éditions limitées ». « Mettre en vente » (dernier jour et nombre d'exemplaires au choix), « Modifier », « Retirer ». La collection part toute seule à minuit (heure de Paris) le dernier jour. Les membres sont prévenus par la cloche. Ce qui a été acheté reste au membre pour toujours.
- **Acheter l'ensemble** : seules les pièces qui manquent sont payées. « Tout porter » met les 4 pièces en une fois. Deux clics n'achètent jamais deux fois, et le dernier exemplaire n'est jamais vendu à deux personnes.
- **Équilibre des crédits** : les 10 premières heures payées de la semaine (vols en compagnie et contrôle ensemble, du lundi au dimanche) le sont en entier, les suivantes à 25 %. Salaires de départ en compagnie : Élève 300, Copilote 400, Commandant 500 ; un CEO peut payer 600 au maximum. Le Créateur peut tout changer dans « Régler les crédits ».
- **Tirets** : les longs tirets sont remplacés par « - » partout sur le site et dans les notifications, anciens messages compris (la liaison avec le bot n'a pas été touchée).

## Vente en euros et nouveaux dessins (30 décembre 2026)

- **Un seul style pour toute la boutique** : écussons en métal gravé d'une seule teinte, cadres en métal, bannières réalistes. Citrouille, cœurs, gâteau, sapin et palmier de dessin animé sont remplacés. Les articles déjà achetés reçoivent la nouvelle version.
- **Trois collections Prestige, vendues en euros** : Obsidienne 2,99 €, Supersonique 3,99 €, Aurore boréale 5,99 € (à la place de Diamant, retirée avant toute vente). Quatre pièces chacune, sans niveau à atteindre, jamais vendues en crédits.
- **Packs de crédits pour les membres** : 9 500 (1,99 €), 25 000 (4,99 €), 70 000 (9,99 €), 110 000 (14,99 €). **Pour la caisse d'une compagnie**, achetés par son CEO dans Compagnies, onglet Argent : 60 000 (4,99 €), 140 000 (9,99 €), 320 000 (14,99 €). Les niveaux de la boutique restent demandés, rien ne compte pour le classement.
- **Paiement chez Stripe** : le site ne reçoit jamais la carte. L'achat est donné une seule fois, après vérification auprès de Stripe, et rendu après une remise à zéro du site ou un compte supprimé puis recréé.
- **Remboursement depuis la boutique** : 24 heures pour une collection (l'acheteur renonce au délai légal en cochant la case), 14 jours pour un pack tant que ses crédits ne sont pas dépensés.
- **Protections** : accord d'un parent pour les moins de 18 ans, 50 € au plus par membre sur 30 jours (réglable), prix en euros affiché à côté des prix en crédits.
- **Page publique** `/conditions-de-vente` : conditions de vente et mentions légales. Page Confidentialité complétée.
- **Créateur** : Administration → Créateur → « Vente en euros ». Prix, contenu des packs, plafond, informations du vendeur, ventes. La vente est fermée au départ et ne s'ouvre que si tout est rempli. Avec une clé d'essai de Stripe, seul le Créateur voit les achats.
- **Boutique plus lisible** : bannières affichées comme de vraies images, plus de fond derrière les écussons, les noms et les cadres, niveau requis écrit sur chaque collection concernée, même pour ceux qui l'ont déjà.
- **Crédits rééquilibrés face aux packs** : prix de la boutique en crédits inchangés, gains des plus actifs réduits (10 heures pleines par semaine au lieu de 20, puis 25 % au lieu de 50 %, 25 crédits par vol contrôlé au lieu de 50, salaire maximum 600 au lieu de 900). « Première classe » (69 000 crédits) demande environ 19 semaines à 8 h de vol par semaine. Ces montants sont ceux de départ : un montant que le Créateur a changé lui-même dans « Régler les crédits » reste le sien.
- **Téléphone** : les onglets de la boutique et des compagnies tiennent dans l'écran, sur deux colonnes ; textes et écussons ne dépassent plus.
- **Prix en euros revus** : collections de 2,99 à 5,99 €, rien au-dessus de 14,99 €, et chaque pack de crédits paie une belle collection entière (Clair de lune, Orage, Première classe, Première classe et Aurore boréale). Avant de payer un pack, le membre voit les collections que son niveau ne permet pas encore d'acheter. Un prix que le Créateur a changé lui-même reste le sien.
- **Bannières animées** : 21 bannières bougent sur le profil et dans la boutique. Les rares (Orage, Réacteur, Aurore boréale, Première classe), les limitées (Volcan, Éclipse, Orbite, Anniversaire, Comète, Banquise) et les trois Prestige. S'y ajoutent Noël, Halloween, Nouvel An, Saint-Valentin, Printemps, et trois scènes d'aviation (Escale de nuit, Tour de contrôle, Routes du ciel). Images superposées qui glissent ou s'effacent, sans calcul lourd pour les téléphones ; tout s'arrête pour ceux qui ont réduit les animations sur leur appareil. Les quatre bannières Prestige ne fonctionnent plus ainsi : ce sont des scènes en direct (voir « Collections Prestige : de vraies animations »).
- **Bannières refaites en paysages** : demande du Créateur, toutes au niveau de l'aurore boréale et de la nuit étoilée. Nouveaux tableaux pour Crépuscule, Grand large, Sommets, Métropole, Poste de pilotage, Banquise et les neuf saisons ; une seule source de lumière, brume au loin, reflets dans l'eau. 14 Juillet : tour Eiffel aux vraies proportions, neuf avions suivis chacun de sa fumée bleue, blanche ou rouge. Plus aucun avion posé sur l'image, sauf Supersonique ; désert et station spatiale repris. Dessins dans `tools/bannieres/paysages.js` et `nuits.js`.
- **Six collections d'aviation** : Côté hublot, Escale de nuit (tableau des départs), Courte finale (plan de descente), Horizon artificiel (écran de pilotage), Tour de contrôle, Routes du ciel (carte dessinée avec les aéroports du site). Règle de style : les ciels et les paysages sont réalistes, les machines et les instruments sont dessinés simplement, en deux ou trois couleurs. Aucun avion entier en 3D ; celui de Piste de nuit est retiré. Écussons, cadres et couleurs de nom assortis. Dessins dans `tools/bannieres/graphiques.js` et `avions.js`.
- **Prime de classement réduite** : seulement les trois premières places, 40, 25 et 15 crédits par jour (avant : 60, 45, 30, et 15 de la 4e à la 10e). Un montant que le Créateur a changé lui-même pour une des trois places reste le sien.
- **Informations du vendeur** : choix entre association loi 1901 et micro-entreprise, avec les libellés et les exemples qui conviennent. Aucune société n'est demandée. Toutes les lignes restent obligatoires pour ouvrir la vente, la loi demande de les afficher.
- **Articles verrouillés plus visibles** : la bannière se voit sous le cadenas, qui passe dans le coin pour les autres pièces.
- **Technique** : `components/Banner.tsx` (images et couches), classes `sb-*` dans `index.css`, dessins dans `tools/bannieres` (`voyages.js`, `animees.js`).
- **Fêtes reconnaissables** : Noël (grand sapin décoré et village éclairé au bord d'un lac, de nuit, neige qui tombe), Halloween (manoir devant la pleine lune, citrouilles éclairées le long de la rive, chauves-souris), Saint-Valentin (un cœur d'étoiles au-dessus d'un lac). Écussons, cadres et noms assortis. Les articles déjà achetés reçoivent la nouvelle version. Dessins dans `tools/bannieres/fetes.js` et `nuits.js`.
- **Nouvelle collection Pâques** (saison, 7 000 crédits les 4 pièces) : lapins devant le soleil levant, œufs peints dans l'herbe, pâquerettes, cadre d'osier. À mettre en vente par le Créateur comme les autres saisons.

## Crédits remis à zéro et réservés au Créateur (30 décembre 2026)

- **Tout repart à zéro** : prix et gains ont changé, les anciens montants n'étaient plus cohérents. Une seule fois, au premier démarrage de cette version : crédits de tous les membres à 0, historique vidé (gains et dépenses), articles achetés retirés, primes du mois et semaine de classement effacées, exemplaires vendus des éditions limitées remis à 0.
- **Compagnies** : toutes à 50 000 crédits, les nouvelles aussi. Les avions achetés sont retirés, chaque CEO reconstruit sa flotte. Un vol en cours se termine et se paie normalement. Les badges « Belle flotte » et « Grande flotte » peuvent être regagnés.
- **Ce qui ne change pas** : comptes, heures, vols, niveaux, badges, compagnies, pilotes, salaires choisis par les CEO, et les autres réglages des crédits. Un badge déjà payé ne rapporte pas une deuxième fois. Un achat payé en euros serait rendu tout seul (aucun à ce jour).
- **Copie de sécurité** : les anciennes valeurs sont copiées dans la base avant d'être effacées (collections « avant_remise_... »). Si le serveur s'arrête au milieu, la remise à zéro reprend au démarrage suivant. Une ligne « Crédits remis à zéro » est écrite dans les logs.
- **Qui gère les crédits** : le Créateur seulement (montants, prix, boutique, ventes). Dans une compagnie, son CEO et le Créateur : acheter ou vendre un avion, régler les salaires, donner une prime. Les administrateurs et les responsables ne peuvent plus rien donner ni changer.
- **Qui peut regarder** : les administrateurs et les responsables voient l'historique de tout le monde. Les administrateurs voient aussi la caisse des compagnies, sans pouvoir y toucher.
- **Bannières vides dans Safari** : la vraie cause est trouvée et corrigée. Safari ne donnait pas toute la largeur au contenu des boutons, la bannière avait donc une largeur de zéro, et les écussons, noms et cadres étaient collés à gauche. Corrigé pour tous les boutons du site, vérifié dans le moteur de Safari.
- **Mentions légales simplifiées** : tant que la vente en euros est fermée, la page publique n'affiche que le nom (SkyCommunity), l'e-mail de contact et l'hébergeur. Une case vide n'est pas montrée. Numéro RNA, adresse, téléphone, TVA et médiateur sont cachés et rangés à part dans le formulaire du Créateur (« Seulement pour vendre en euros »). La vente ne peut toujours pas s'ouvrir sans eux.

## Boutique : packs en haut, bannières corrigées (30 décembre 2026)

- **Packs de crédits tout en haut** de la boutique, premier bloc de la page. Une image par pack, l'avion monte avec le prix : Décollage, Montée, Croisière, Stratosphère. Chaque carte montre les crédits, le nombre de crédits pour 1 €, le bonus par rapport au premier pack (+5 %, +47 %, +54 %, calculé sur les vrais prix) et le pack le plus avantageux. Pour les compagnies : des dérives aux couleurs de SkyCommunity, une, trois, puis toute la flotte. Prix et contenus inchangés.
- **Aurore boréale devient une collection Prestige** (5,99 €) à la place de Diamant, supprimée. Un membre qui aurait payé une pièce d'Aurore en crédits la garde, même après un remboursement en euros.
- **Nouvelle collection Canyon** à l'ancienne place d'Aurore boréale, aux mêmes prix en crédits et au même niveau : falaises au coucher du soleil, puis crépuscule, puis nuit étoilée.
- **Tour de contrôle et Radar échangent leurs places** : la Tour passe à 4 000 crédits les quatre pièces, sans niveau ; le Radar à 20 700 crédits, niveau Pilote confirmé ou ATC Confirmé.
- **Radar animé** : le balayage tourne, les avions avancent à chaque série de tours. Le cadre et le nom bougent aussi.
- **Avion redessiné partout** (Ciel clair, Orage, Première classe, Éclipse, Volcan, packs) : silhouette simple en 2D, deux ailes vers l'arrière, queue affinée comme sur un avion de ligne. Avant, une seule aile se voyait et elle partait vers l'avant.
- **Orage** : plus de lumières inexpliquées dans le ciel. **Ciel clair** : l'ancien avion et ses traînées sont revenus, sans la petite boule. **Première classe** : l'avion doré est revenu.
- **Concorde** : il traverse la bannière tout droit, de gauche à droite.
- **Aube en croisière** : poste de pilotage refait, vitres réalistes, écrans et bas du tableau de bord visibles en entier.
- **Côté hublot** : logo SkyCommunity sur le winglet.
- **Technique** : dessins dans `tools/bannieres` (`packs.js`, `canyon.js`, `cockpit.js`), images des packs dans `src/assets/packs`.

## Gains baissés selon le niveau (30 décembre 2026)

- **Demande du Créateur** : les gains étaient trop généreux, surtout pour les hauts niveaux. La baisse est plus forte quand le niveau monte.
- **ATC, par heure avec du trafic** : Débutant 300 (avant 350), Confirmé 400 (avant 500), Expert 500 (avant 650). Toujours 25 crédits par vol contrôlé.
- **Pilotes, salaire de départ par heure contrôlée** : Élève 300, Copilote 400, Commandant 500, comme les ATC. Un CEO peut payer 600 au maximum (avant 750) : un salaire plus haut déjà choisi est ramené à 600 tout seul.
- **Ce que ça donne pour un ATC**, avec 3 vols par heure : les collections sans niveau demandent 6 à 17 h, celles du niveau Confirmé 16 à 48 h, celles du niveau Expert 52 à 120 h.
- **Inchangé** : prix de la boutique, packs, badges, prime de classement, 10 heures payées en entier par semaine puis 25 %. Les crédits déjà gagnés restent. Un montant que le Créateur a changé lui-même dans « Régler les crédits » reste le sien.

## Strips : altitudes dans l'ordre du vol (30 décembre 2026)

- Sur le strip et dans son formulaire : montée initiale, puis croisière, puis approche. Avant, la croisière était en premier.

## Boutique : phrase retirée (30 décembre 2026)

- La petite phrase sous les packs est retirée de la boutique et de la page des compagnies.

## Audit de l'affichage sur tous les écrans (30 décembre 2026)

- **Ce qui a été vérifié** : environ 95 pages et fenêtres du site sur 47 tailles d'écran (iPhone SE au 17 Pro Max, téléphones Android de 280 à 440 px, téléphones pliants, téléphones couchés, iPad seuls ou en écran partagé, tablettes, ordinateurs de 900 à 3440 px), avec les trois types de compte et des noms très longs. Un programme cherche sur chaque écran ce qui dépasse, ce qui est coupé, ce qui est caché et ce qui passe sous l'encoche.
- **Plus aucune page ne glisse sur le côté** : c'était le cas du planning, des absences, de la page d'un événement et des aéroports quand un nom était long.
- **Téléphone couché** : sur le radar, la carte est à gauche et le panneau à droite (avant, la carte ne faisait que 110 px de haut). Boutique : l'aperçu ne cache plus les articles. Bandeaux et boutons de langue hors de l'encoche.
- **Carte** : toute la France est visible à l'ouverture sur les petits ordinateurs. Sur la carte des pilotes, les étiquettes des avions ne s'écrivent plus l'une sur l'autre : elles prennent plus de places possibles et, sans place, attendent un zoom. Les contrôleurs les gardent toutes, sauf en vue très éloignée.
- **Alertes en bas de l'écran** : on peut descendre jusqu'au bout de la page, l'alerte ne cache plus la fin. Téléphone couché, elle tient sur une seule ligne.
- **Fenêtres** (achat, création d'un événement, fermeture anticipée, aide à l'installation) : elles passent au-dessus de la barre du haut et du menu du bas, et s'ouvrent sur leur titre.
- **Classement** : montants de la prime en entier, premier du podium centré, points sous le nom sur les petits téléphones.
- **Compagnies** : solde, caisse et noms en entier, lignes de l'onglet Argent sur deux lignes sur téléphone, lien de retour décollé de la carte.
- **Textes en entier** : nom du membre sur son profil, noms dans l'administration, les avis et les absences, motif et réponse de ses propres absences.
- **Au doigt** : les petits boutons passent à 32 px de haut sur téléphone et tablette. Petits titres des strips un peu plus grands.
- **Très petits écrans (280 à 360 px)** : barre du haut, menu Plus, onglets, choix du vol, réglages des crédits et bas de la page de connexion revus.
- **Technique** : `desk`, `short` et `side` dans `index.css` ; colonnes `1fr` écrites `minmax(0,1fr)` pour qu'un texte long n'élargisse jamais la page.

## Retours du 30 décembre (contrôle à LFPG)

- **Avis des deux côtés à la fermeture** : quand un contrôleur ferme sa fréquence, il peut donner son avis sur les pilotes qu'il a gardés au moins jusqu'au décollage, ou jusqu'au poste à l'arrivée, même s'ils volent encore. Ces pilotes reçoivent en même temps la demande d'avis sur lui. Un bouton permet de tout garder pour plus tard.
- **Roulage à 20 nœuds** : les avions roulent à 20 nœuds sur le radar. Le pilote voit « 20 nœuds maximum » quand il commence à rouler, puis pendant tout le roulage.
- **Début du roulage autorisé par le contrôleur** : sur un vol contrôlé, le contrôleur clique sur « Autoriser le début du roulage ». Le pilote est alors prévenu et confirme. Avant, il ne peut pas partir. Sans contrôleur, rien ne change.
- **Strips qui disparaissaient** : la liste attendait la météo de chaque aéroport, et affichait « aucun vol » pendant ce temps. Elle s'affiche maintenant tout de suite.
- **Noms des taxiways** : ils suivent la carte pendant les déplacements et sont écrits plus souvent quand on zoome. Chaque aéroport est dessiné à part, pour éviter les blocages.
- **Fond de carte** : le message orange et la carte de secours n'apparaissent plus pour quelques images manquées, seulement si le fond ne répond vraiment plus. Ils disparaissent tout seuls quand il revient.
- **Bretelles dans le texte du roulage** : les petites voies entre deux taxiways sont écrites (B > QB7 > Q à LFPG), sur tous les aéroports.
- **BD20 à LFPG** : cet ancien nom venait d'OpenStreetMap. La courbe porte maintenant le nom de sa bretelle, QB7.
- **Recharger le site chez tout le monde** : nouveau bouton du Créateur dans Administration, à utiliser après une mise à jour du serveur. Toutes les pages ouvertes se rechargent en une à deux minutes.
- **Boutique** : les phrases sous le titre « Packs de crédits » sont retirées.

## Crédits des anciens badges et solde des membres (30 décembre 2026)

- **Crédits des badges remis** : la remise à zéro avait aussi effacé les crédits reçus grâce aux badges. Au prochain démarrage du serveur, chaque membre qui avait déjà été payé pour un badge reçoit de nouveau ses crédits, au tarif actuel. C'est fait une seule fois, sans rien enlever à ce qui a été gagné depuis, et noté dans l'historique des crédits de chacun. Les caisses des compagnies ne changent pas.
- **Solde sur les profils** : le Créateur voit le solde de crédits de chaque membre en haut de son profil. Les autres membres et les administrateurs ne le voient pas à cet endroit.

## Nouveaux badges pour les contrôleurs (30 décembre 2026)

- **9 badges de plus, 14 en tout** : English only, Comme un local (en anglais dans un pays anglophone), Sans frontières (5 pays), Les six continents (sans l'Antarctique), Dans la cour des grands (un grand aéroport), Veilleur de nuit, Pilier de la fréquence (50 fois), On recommence (contrôler une remise de gaz), Heure de pointe (8 vols en une session).
- **« Tenir une fréquence »** : au moins 1 heure, avec au moins un vol d'un autre membre vraiment contrôlé, comme pour « Vols contrôlés » : au départ il a quitté la zone, en croisière il l'a traversée, à l'arrivée il est au poste. Un avion resté à son poste ne suffit pas. Les sessions d'avant cette version gardent l'ancienne règle (un avion suffit). Les niveaux ATC ne changent pas.
- **Badge pilote « Bien guidé »** : voler avec 5 contrôleurs différents (300 crédits). Avant, il demandait 10 vols avec un contrôleur, la même chose qu'« Équipage régulier ». Un contrôleur compte s'il a suivi sa partie du vol jusqu'au bout, sur un vol contrôlé. Ceux qui ont déjà reçu les crédits de ce badge le gardent.
- **Ce qui est déjà fait compte** pour les pays, les continents, les grands aéroports, la nuit et les 50 fois. La langue et le nombre de vols par session comptent à partir de cette version. La langue est celle choisie à l'ouverture de la fréquence.
- **Crédits, une seule fois** : Six continents 1 200, Pilier de la fréquence 500, Sans frontières 300, Heure de pointe 300, Cour des grands 100, On recommence 100. Les trois autres n'en donnent pas. Le Créateur peut changer les montants dans « Régler les crédits ».

## Huit badges de plus (31 décembre 2026)

- **Pilotes, avec crédits** : Tour du monde (se poser sur 6 continents, sans l'Antarctique, 1 000 crédits), Habitué des hubs (se poser sur 10 grands aéroports, 400 crédits). Comme pour les autres badges de vol, les crédits demandent des vols avec au moins 5 minutes de contrôle.
- **Pilotes, sans crédits** : Aller-retour (revenir à son point de départ en moins de 24 h), Transatlantique (traverser l'Atlantique).
- **Contrôleurs, sans crédits** : Longue haleine (tenir une fréquence pendant 3 h), Passage de relais (prendre la relève d'un contrôleur).
- **Pour tout le monde, sans crédits** : Double casquette (terminer 5 vols et en contrôler 5), Au rendez-vous (participer à un événement : s'y inscrire, puis voler ou contrôler sur un de ses aéroports pendant l'événement).
- **Total** : 16 badges pour les pilotes, 16 pour les contrôleurs, 4 pour tout le monde. Les vols et les sessions déjà faits comptent.

## Boutique, badges, planning et textes refaits (31 décembre 2026)

- **Boutique refaite** : les articles sont rangés par rayons (À la une, Éditions limitées, Prestige, Aviation, Ciels et paysages, puis par article). Les collections ont un bandeau « Édition limitée », de saison ou « Prestige », avec le temps restant et le stock. L'aperçu du profil reste visible pendant un essai. Les bannières ne changent pas.
- **Phrases de vente** : « Un profil qui ne ressemble qu'à vous, du cadre à la bannière. Et chaque achat, les autres le voient. » Côté compagnie : « Remplir la caisse ».
- **Badges** : vrais insignes en métal (or, argent ou bronze selon la difficulté) : ailes pour les pilotes, radar pour les contrôleurs, lauriers pour la communauté, blason pour les compagnies. Les crédits déjà reçus et ceux à débloquer sont écrits clairement.
- **Demandes de modification du planning** : un tableau avant / après montre l'aéroport, la position, le jour, l'horaire et la fréquence, avec ce qui change en jaune.
- **Motif obligatoire** : un contrôleur doit écrire pourquoi il demande la modification.
- **Planning** : le bloc « Annoncer une disponibilité » a la même hauteur que la semaine, jusqu'à dimanche.
- **Vols actifs** : recherche, phase et aéroport réunis en un seul bloc.
- **Majuscules** : tous les libellés du site commencent par une majuscule.
- **Barre de recherche** : « Cap sur LFPG, AFR505… ».
- **Police** : IBM Plex sur tout le site, logo compris. Les codes, les heures et les fréquences utilisent la version à largeur fixe de la même police.
- **Choix du rôle** : chaque carte ouverte a son bouton (« Commencer à voler », « Commencer à contrôler »). Plus de vide sous le texte quand l'autre carte est verrouillée.

## Vols oubliés et avion bloqué au roulage (31 décembre 2026)

- **Vol oublié au parking d'arrivée** : un vol arrivé mais jamais terminé est maintenant annulé après 10 minutes sans action, comme un vol posé. Avant, il restait affiché sans fin. Le pilote est prévenu sur sa fiche et en message privé Discord, et peut dire « Je suis toujours là ». Après un redémarrage du site, tout le monde a de nouveau 10 minutes.
- **Chemin parcouru** : une fois l'avion posé, toute la route s'affiche en trait plein. Avant, elle redevenait en pointillé, comme si le vol n'avait pas commencé.
- **Avion bloqué au roulage** : un avion noté « Point d'attente » que le contrôleur ramène en arrière repasse en « Roulage » et repart tout seul. Avant, il restait figé au milieu du taxiway. Un avion déjà bloqué repart avec « Continuer ».

## Seuls les vols contrôlés comptent (31 décembre 2026)

- **Pourquoi** : des membres lançaient un long vol le soir sur le site sans le faire dans le jeu, pour gagner des heures.
- **La règle** : un vol qui n'a pas été contrôlé ne compte plus. Il n'apporte ni heures, ni points au classement, ni crédits, ni badges, ni heures dans la compagnie. Il reste dans l'historique avec son replay.
- **Un vol contrôlé** : au moins 5 minutes avec un contrôleur, hors parking. Il compte alors en entier. Personne ne peut se contrôler soi-même.
- **Anciens vols** : ils sont jugés de la même façon. Les heures, le titre et la place au classement peuvent donc baisser. Les crédits déjà gagnés restent.
- **Badges de vol** : ceux qui rapportent des crédits demandent maintenant des vols contrôlés, et c'est écrit dessus (« Terminer 10 vols contrôlés »). Un badge gagné sans contrôleur, dont les crédits attendaient encore, redevient « à gagner » avec le vrai compte (1/10). Le cadre jaune « crédits à débloquer » n'existe plus. Un badge dont les crédits ont été reçus reste gagné. Même chose pour les badges des compagnies. La reprise se fait une seule fois, au premier démarrage du site, et ce qui est repris est gardé de côté (`badges_before`).
- **Le pilote est prévenu** : avant de créer son vol, sur la fiche du vol à l'arrivée, et dans l'historique (« Non contrôlé »). La règle est aussi écrite dans le classement et au-dessus des badges.
- **Textes des badges** : tous les badges de vol, pilotes et compagnies, disent maintenant qu'il faut des vols contrôlés (« Voler 500 heures contrôlées, tous pilotes confondus »). Le calcul ne change pas.
- **Contrôlé ou non, écrit partout** : chaque vol terminé porte « Contrôlé », « Non contrôlé » ou « Trop court » (contrôlé, mais terminé bien trop vite, il ne compte pas). C'est visible dans les vols d'un profil, dans Mes vols, dans l'Historique et en haut du replay.
- **Compteurs du profil** : côté pilote, vols contrôlés, vols non contrôlés et vols annulés. Côté ATC, vols contrôlés, sessions contrôlées (au moins un trafic) et sessions non contrôlées (aucun trafic). Une session est comptée à sa fermeture.
- **Absences et suspensions** : rien ne change. Un vol non contrôlé montre toujours que le pilote est actif.
- **Formation** : rien ne change.
- **Phrase des avis** : elle ne parle plus seulement de « parfait ». « Un avis sert à progresser. Dites ce qui était bien, ce qui l'était moins, les erreurs s'il y en a eu, et un conseil pour la prochaine fois. »
- **Aide du classement** : « Chaque jour avec un vol contrôlé » au lieu de « Chaque jour où vous avez volé ».

## La même règle pour les ATC (31 décembre 2026)

- **La règle** : un vol compte s'il a été contrôlé, une fréquence compte si elle a contrôlé un vol. Une fréquence vide ne donne ni heures, ni points, ni titre, ni badge.
- **Fermée trop tôt** (moins de 30 minutes, ou moins d'1 heure avec un avion) : ni heures, ni points, ni crédits. L'ATC est prévenu avant de fermer, juste après, et dans la cloche, même s'il ferme depuis Discord ou perd sa connexion.
- **Points** : les mêmes que les pilotes, 10 par heure, 4 par vol contrôlé, 3 par jour avec un vol contrôlé (30 derniers jours). Tout est ajouté à la fermeture. Si un avion est encore dans la zone, la session compte dès que sa partie est finie.
- **« Vol contrôlé »** : un seul sens partout (niveaux, badges, points, 25 crédits, page de suivi). La partie de l'ATC est finie : l'avion a quitté sa zone, ou il est au parking.
- **Session du niveau ATC** : il faut un vol contrôlé, un avion resté au poste ne suffit plus.
- **Temps au sol** : 20 minutes au maximum pour chaque ATC. Avant, elles étaient partagées entre tous.
- **Badges « Galons de commandant » et « Cinq cents heures »** (compagnie) : les crédits arrivent en même temps que le badge.
- **Anciennes heures ATC** : recalculées une seule fois au démarrage avec le journal. Les sessions vides ne comptent plus. Une ancienne session fermée tôt compte si elle a contrôlé un vol. L'ancien chiffre est conservé.

## Onglet Strips (31 décembre 2026)

- **Haut de l'onglet refait** comme « Vols actifs » : un seul bloc avec l'aéroport, puis « Tous, Départs, Arrivées, Transit ». « Tout voir » enlève l'aéroport choisi. Un centre choisit entre « Mon secteur » et « Tous les vols ».
- **Quand il n'y a aucun vol** : un seul message clair, dans les onglets Strips et Vols actifs, au lieu des cadres en pointillé.

## Boutique : ordre, prix et nouveaux décors (31 décembre 2026)

- **Tout l'ordre revu**, du plus simple au plus travaillé. Les images simples ouvrent la boutique (Ciel clair 2 200 crédits, Courte finale 2 500, Brume, Crépuscule, Horizon artificiel...). Les plus belles et celles qui bougent sont en haut (Radar 23 000, Réacteur 26 000, Nuit étoilée 30 000, Routes du ciel 34 000, Canyon 38 000, Première classe 69 000). « Nuit étoilée » était beaucoup trop bon marché, « Courte finale » et « Horizon artificiel » trop chères.
- **Deux échanges ensuite**, pour que ce qui bouge coûte plus cher que ce qui est fixe : Orage passe à 14 400 et Métropole à 7 400 ; Tour de contrôle passe à 6 550 et Côté hublot à 4 900. Ces prix remplacent ceux des sections plus anciennes de ce fichier.
- **Niveau demandé** suivant le même ordre : les 9 premières collections, les saisons et Anniversaire sont pour tous ; les 10 suivantes et les éditions limitées demandent Pilote confirmé ou ATC Confirmé ; les 5 dernières demandent Commandant ou ATC Expert.
- **12 collections dans chaque rayon** : « Roulage » (un aéroport la nuit vu du dessus, les feux verts courent jusqu'à la piste) arrive dans Aviation, « Lavande » (la Provence au couchant) dans Ciels et paysages.
- **Collections Prestige : de vraies animations** : demande du Créateur, les anciennes (deux images qui se fondent l'une dans l'autre) étaient trop pauvres pour des collections payantes. Les quatre bannières et les quatre cadres sont maintenant des scènes calculées en direct par la carte graphique.
  - **Obsidienne** : de l'or fondu part du cœur de la pierre, remplit les fissures, éclaire la roche, puis refroidit en métal. Reflet de lampe qui glisse sur la pierre polie, étincelles.
  - **Supersonique** : la Terre défile, les moteurs battent, puis la postcombustion s'allume : onde de choc, cône de vapeur, l'avion bondit en avant. Autour de la photo, un delta fait le tour avec sa flamme.
  - **Éclipse** : la couronne rayonne, les nuages défilent, puis l'anneau de diamant éclate et la lumière court sur les nuages, une fois à droite, une fois à gauche. Sur le cadre, la photo prend la place de la Lune.
  - **Aurore boréale** : de grands rubans de lumière qui serpentent et se replient dans le ciel, comme sur les vraies photos d'aurores, verts en bas, puis violets avec une touche de rose tout en haut. Une vague lumineuse les parcourt, le lac et la neige prennent leur couleur, et des étoiles filantes passent. Le cadre est un anneau bien rond, avec les mêmes rubans qui ondulent dedans, et l'écusson montre une montagne enneigée sous l'aurore, avec son reflet dans le lac.
  - Les noms et les écussons des quatre collections ont aussi leur propre animation. Dans les listes (classement, événements), cadres et écussons restent fixes.
  - Image nette en mouvement : plus de grain qui bouge sur les bannières, plus de grésillement dans l'eau du lac, et la netteté remonte toute seule quand la machine n'est plus occupée.
  - Sur les appareils : une scène ne tourne que si elle est à l'écran, et s'arrête 12 secondes après qu'on est passé sur une autre fenêtre (le simulateur garde toute la carte graphique). Netteté baissée toute seule sur une machine lente, image fixe sans carte graphique ou si le membre a demandé moins d'animations.
- **Quatre collections Prestige, en euros seulement** : Obsidienne 2,99 €, Supersonique 3,99 €, Éclipse 4,99 €, Aurore boréale 5,99 €. Éclipse était une édition limitée en crédits : un membre qui en aurait déjà une pièce la garde.
- **Packs de crédits** : Décollage passe de 9 500 à 10 000 crédits (1,99 €) et Montée de 25 000 à 30 000 (4,99 €), pour que chaque pack soit nettement plus avantageux que le précédent (+20 %, +39 %, +46 %). La ligne « crédits pour 1 € » est remplacée par quelques mots par pack : Pour bien commencer, Pour prendre de la hauteur, Pour se faire plaisir, Pour voir les choses en grand.
- **Vitrine « Toute l'année »** : le rayon Aviation montre Poste de pilotage, Côté hublot et Piste de nuit, trois images qui vont ensemble.
- **Bannières en entier** : dans Aviation et Ciels et paysages, une collection par ligne avec sa bannière complète et nette (avant : deux par ligne, bannière coupée, assombrie et tirée d'une petite image). Même chose dans le rayon Bannières.
- **Aviation, un seul style** : cinq bannières refaites en réaliste. Tour de contrôle (tour au crépuscule), Courte finale (l'arrivée vue du poste, ville allumée), Roulage de nuit (taxiway mouillé, lumières vertes à suivre, panneaux), Horizon artificiel (vrais instruments sous verre, article renommé « Planche de bord »), Écran radar (poste d'un contrôleur, le balayage tourne dans l'écran).
- **Noms longs** : dans l'aperçu de la boutique, un nom long passe sous la photo et sur deux lignes au lieu d'être coupé.
- **Éditions limitées** : la boutique affiche « Reste 3 unités », sans dire sur combien. Le total n'est visible que dans l'Administration.
- **Achat d'une collection en euros** : la mention du remboursement pendant 24 heures n'est plus affichée au moment d'acheter. La règle elle-même ne change pas, elle reste dans les conditions de vente.
- **Prix en crédits seuls** : l'équivalent « ≈ » en euros à côté des prix en crédits est retiré.
- **Nouvelle saison : Hiver** (proposée du 7 janvier au 10 mars), un lac gelé, des sapins sous la neige, un chalet éclairé, la neige qui tombe.
- **Nouvel An** : de vraies fusées montent, éclatent et retombent, avec leur reflet dans l'eau. Rien n'est calculé quand la bannière n'est pas à l'écran, et l'image reste fixe pour ceux qui ont coupé les animations.
- **Halloween** : plus d'eau. Le manoir est au bout d'un chemin, dans une forêt, avec les citrouilles de chaque côté.
- **Anniversaire** : le logo SkyCommunity en or et en relief, avec des serpentins et des confettis qui tombent. Au prix d'une saison (7 000), pour tous.

## Logo animé sur la page d'accueil (31 décembre 2026)
- **Page de connexion, thème Standard** : le logo s'anime. L'avion sort par le haut du cercle, revient par le bas derrière le « SC » et se repose à sa place, le dégradé du cercle fait un tour et un reflet passe sur les lettres. Environ 4 secondes de mouvement, puis une pause, toutes les 8 secondes.
- Au repos, il est identique au logo d'origine. Les thèmes Noël, Halloween et Pâques gardent leur logo fixe, et il reste immobile pour ceux qui ont réduit les animations sur leur appareil.
