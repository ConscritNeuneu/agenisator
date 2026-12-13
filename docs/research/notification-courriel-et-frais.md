# Notification du procès-verbal par courriel et imputation du coût de la lettre recommandée

Recherche pour le ticket #108, datée du 13 décembre 2026. Elle prolonge la section 5 (« Modes de remise et date de départ ») de la note `docs/research/notification-pv-opposants-defaillants.md` (branche `research/100-notification-opposants-defaillants`, ticket #100), sans la répéter. Le périmètre est le même : syndicat de droit commun ou coopératif, syndic non professionnel et non rémunéré.

La pratique envisagée par la copropriété est la suivante. Le syndic envoie la lettre post-AG et le PV signé par **courriel simple**, éventuellement signé en S/MIME. Le copropriétaire qui accuse réception rapidement est réputé notifié. Les autres reçoivent une **lettre recommandée postale**, dont le coût leur est imputé.

## Textes consultés

La loi et le décret proviennent des PDF consolidés du dépôt : [loi](../../loi_65-557_regime_copropriete.pdf) en l’état au 30 novembre 2026, [décret](../../decret_67-223_application_loi_65-557.pdf) « en vigueur au 11/12/2026 ». Légifrance refuse les consultations automatisées (HTTP 403). Les articles R. 53 à R. 53-4 du code des postes et des communications électroniques (CPCE) ont été lus dans le [décret n° 2018-347 du 9 mai 2018 publié au JO][d2018], qui les a créés. Le texte de l’art. L. 100 CPCE vient du [guide pratique de la LRE de la DGE (2021)][dge], faute d’accès à Légifrance. Le règlement eIDAS a été lu sur [EUR-Lex][eidas], dans sa version initiale ; le règlement (UE) 2024/1183 l’a modifié depuis, et les art. 43 et 44 n’ont pas été recomparés à la version consolidée.

| Texte | Version retenue |
| --- | --- |
| Loi, [art. 42-1][loi] | Depuis le 11 avril 2024 (loi n° 2024-322, art. 38). |
| Loi, [art. 10 et 10-1][loi] | Art. 10-1 depuis le 1er juin 2020 (ordonnance n° 2019-1101). |
| Décret, [art. 64 à 64-4 et 65][decret] | Depuis le 25 décembre 2025 ([décret n° 2025-1292][d2025]). |
| Décret, [art. 64-5 à 64-9][decret] | Depuis le 4 juillet 2020 (décret n° 2020-834). |
| Décret, [annexe 1, contrat type de syndic][decret] | Version du PDF, points 7.1.5, 7.2.1 et 9 ; annexe 2, point I-4°. |
| CPCE, art. L. 100 et [R. 53 à R. 53-4][d2018] | R. 53 à R. 53-4 depuis le 1er janvier 2019. |
| Règlement (UE) n° 910/2014 (eIDAS), [art. 25, 26, 43 et 44][eidas] | Texte initial. |

## 1. Un courriel simple ou signé vaut-il notification ?

### Ce que dit le texte

L’art. 42-1 de la loi pose le principe : « Les notifications et les mises en demeure sont valablement faites par voie électronique. » Le décret précise **comment**. Depuis le 25 décembre 2025, l’art. 64 ne connaît que deux procédés électroniques :

> 1° Soit par lettre recommandée électronique dans les conditions prévues aux articles R. 53 à R. 53-4 du code des postes et des communications électroniques ;
>
> 2° Soit au moyen d’un procédé électronique mis en œuvre par l’intermédiaire d’un prestataire de services de confiance qualifié et garantissant l’intégrité des données, la sécurité, ainsi que la traçabilité des communications, dans les conditions prévues aux articles 64-5 à 64-9.

[Décret, art. 64][decret]

L’art. 64-1 ajoute la LRAR postale, « par exception », pour le copropriétaire qui l’a demandée. L’art. 64-3 n’admet la remise contre récépissé ou émargement que pour les convocations et l’avis de l’art. 59. Aucun texte ne mentionne le courriel ordinaire, ni l’accusé de réception donné par le destinataire. [Décret, art. 64-1 et 64-3][decret]

### Pourquoi le courriel, même signé et acquitté, ne remplit pas ces conditions

| Exigence | Courriel S/MIME avec accusé du copropriétaire | Source |
| --- | --- | --- |
| Service fourni par un prestataire de services de confiance **qualifié** | Non : le syndic envoie lui-même, par sa messagerie. Le certificat S/MIME peut venir d’une autorité qualifiée, mais c’est un service de signature, pas d’envoi recommandé. | [eIDAS, art. 44 § 1 a][eidas] · [Décret, art. 64][decret] |
| Vérification initiale de l’identité du destinataire, au moins au niveau « substantiel » | Non : aucune vérification d’identité de la personne qui lit l’adresse. | [CPCE, art. R. 53-1][d2018] |
| Preuve de dépôt horodatée par un horodatage électronique **qualifié** | Non : l’en-tête `Date` d’un courriel est déclaratif. | [CPCE, art. R. 53-2][d2018] · [Décret, art. 64-5][decret] |
| Avis électronique du prestataire avec mention de la date de transmission, lien de téléchargement valable 21 jours | Non. | [Décret, art. 64-6][decret] |
| Conservation par le prestataire des preuves pendant au moins un an | Non : tout repose sur les archives du syndic. | [CPCE, art. R. 53-2 et R. 53-3][d2018] · [Décret, art. 64-5 et 64-8][decret] |

La signature S/MIME apporte l’origine et l’intégrité du message. Au mieux, c’est une signature électronique avancée au sens de l’art. 26 eIDAS ; elle est recevable comme preuve (art. 25 § 1) mais ne dit rien de l’identité du destinataire ni du moment de la réception. L’accusé du copropriétaire prouve qu’il a reçu le message. Il ne transforme pas le courriel en l’un des procédés de l’art. 64. [eIDAS, art. 25 et 26][eidas]

Les sources pratiques concluent de même. La CLCV, à jour du décret de 2025 : « Un simple e-mail ne suffit pas. » et « Un simple mail avec demande d’avis de lecture ne constitue donc en aucun cas une notification électronique ». Service-public décrit la notification électronique du PV aux opposants et défaillants par lettre recommandée électronique ou par prestataire de services de confiance qualifié, sans autre voie (page vérifiée le 18 février 2026). [CLCV, mars 2026][clcv] · [Service-public, F2636][sp-pv]

**Attention à une confusion.** Le GRECCO cite « l’envoi par mail avec demande d’accusé de réception » comme moyen de **la demande du copropriétaire** de recevoir les notifications par voie postale (art. 64-4 : « tout moyen permettant d’établir avec certitude sa date de réception »). Il ne s’agit pas d’un mode de notification par le syndic. [GRECCO, préconisation n° 19][grecco] · [Décret, art. 64-4][decret]

### Conséquence : le délai de deux mois ne court pas

L’art. 42 al. 2 fait courir le délai de contestation « à compter de la notification du procès-verbal », à peine de déchéance. La forclusion s’interprète strictement et la preuve d’une notification régulière incombe au syndicat ; à défaut, le délai ne court pas et l’action reste ouverte cinq ans (note du ticket #100, section 2). Les juges du fond rapportés par la doctrine exigent la forme de l’art. 64 :

- TJ Paris, 2 juillet 2024, n° 23/00062 : « la preuve que la notification du procès-verbal a bien été effectuée, et de manière régulière, incombe au syndic », dans la forme de l’art. 64. Rapporté par [Kohen avocats][kohen-delai], non vérifié.
- CA Montpellier, 2 décembre 2025, n° 21/01129 : sans notification régulière, le délai ne court pas. Même source, non vérifié.
- Une remise en main propre du PV « hors le cadre des formalités légales, ne saurait valoir notification régulière » (TJ Tulle, cité dans une recherche, référence exacte non retrouvée).

Aucune décision trouvée ne statue sur un PV notifié par courriel ordinaire depuis 2025, ni sur l’effet d’un accusé de réception du destinataire. Un juge pourrait être tenté de retenir la date de l’accusé comme date de connaissance effective, mais aucun texte ni arrêt ne l’autorise ; le délai de l’art. 42 court de la *notification*, pas de la connaissance. Confiance : élevée sur l’irrégularité du mode, faible sur la position qu’adopterait un juge face à un accusé exprès.

**Effet pervers de la pratique envisagée.** Les copropriétaires coopératifs, qui accusent réception du courriel, seraient précisément ceux à l’égard desquels le délai ne court jamais. Seuls ceux qui reçoivent la LRAR seraient régulièrement notifiés. Pour une décision de travaux des art. 25 ou 26, l’art. 42 al. 3 interdit l’exécution avant l’expiration du délai de deux mois ; si ce délai ne court pas pour un opposant ou défaillant, la décision reste contestable cinq ans.

### Changement minimal pour rendre la notification électronique régulière

1. **Remplacer le courriel par une lettre recommandée électronique** d’un prestataire qualifié (service « QeRDS » sur la liste de confiance européenne, ou prestataire qualifié par l’ANSSI). C’est le 1° de l’art. 64. Le prestataire vérifie l’identité du destinataire (R. 53-1), délivre les preuves de dépôt, de réception ou de non-réclamation (R. 53-2, R. 53-3) et les conserve un an. [DGE, guide pratique][dge] · [CPCE, art. R. 53 à R. 53-4][d2018]
2. **Envoyer à l’adresse électronique notifiée** par le copropriétaire au syndic (art. 65), et non à une adresse recueillie de façon informelle. Le GRECCO recommande de n’utiliser que des adresses « recueillies par voie de notification ». [Décret, art. 65][decret] · [GRECCO][grecco]
3. **Recueillir par écrit le consentement à la LRE.** L’art. L. 100 I al. 2 CPCE exige que le destinataire non professionnel ait « exprimé à l’expéditeur son consentement à recevoir des envois recommandés électroniques ». La DGE indique qu’il appartient à l’expéditeur de s’en assurer, et renvoie pour la copropriété aux art. 64 et suivants du décret. Depuis 2024, l’art. 42-1 de la loi ne subordonne plus la voie électronique à l’accord exprès du copropriétaire ; on peut soutenir qu’il déroge à L. 100 et que la notification de l’adresse (art. 65) vaut consentement. Aucune source trouvée ne tranche cette articulation. Un consentement écrit, recueilli avec l’adresse, supprime le doute pour un coût nul. [DGE, guide pratique, p. 7 et note 10][dge] · [GRECCO][grecco]
4. **Garder le courriel comme copie d’information**, sans lui attacher d’effet juridique. Il peut annoncer la LRE et joindre le PV en clair.

Le 2° de l’art. 64 (procédé d’un prestataire qualifié selon les art. 64-5 à 64-9) est une autre voie. Elle suppose aussi un prestataire qualifié, qui délivre récépissé et avis électronique. Pour un syndic bénévole, une LRE achetée à l’unité est la voie la plus simple. Le coût unitaire d’une LRE n’a pas été vérifié.

### Date de départ du délai

| Mode | Point de départ | Source |
| --- | --- | --- |
| LRE (art. 64 1°) ou procédé qualifié (art. 64 2°) | Lendemain de la transmission, par le prestataire, de l’avis électronique informant le destinataire d’un envoi. L’acceptation, le téléchargement ou le rappel à 48 heures ne déplacent pas ce point. | [Décret, art. 64 al. 2 et 64-7][decret] |
| LRAR postale (art. 64-1) | Lendemain de la première présentation au domicile, pli retiré ou non. | [Décret, art. 64-1][decret] · note du ticket #100, section 2 |
| Courriel simple, signé ou non, avec ou sans accusé | Aucun point de départ prévu. | — |

**Deux incohérences de texte à signaler.**

- R. 53-3 donne au destinataire d’une LRE quinze jours pour accepter ou refuser l’envoi, sans connaître l’expéditeur. L’art. 64 du décret fait pourtant courir le délai dès le lendemain de l’avis, et l’art. 64-6 exige que l’avis porte le nom de l’expéditeur. Le décret étant spécial, la lecture retenue est que le délai court du lendemain de l’avis même si le destinataire n’accepte pas. Le prestataire choisi doit pouvoir produire un avis conforme à l’art. 64-6 (nom de l’expéditeur, objet, mention reproduite). [CPCE, art. R. 53-3][d2018] · [Décret, art. 64 et 64-6][decret]
- Les art. 64-5 à 64-7 et 64-9, inchangés depuis 2020, renvoient encore à l’ancienne numérotation (« article 64-2 » pour le procédé électronique, « articles 64-1 à 64-4 » pour l’administrateur provisoire). La mention obligatoire de l’avis (art. 64-6 4°) cite donc un « second alinéa de l’article 64-2 » qui traite désormais d’autre chose. [Décret, art. 64-5 à 64-9][decret]

### LRAR envoyée sans demande de voie postale

L’art. 64-1 la présente comme une exception. Le GRECCO juge la voie postale toujours valable pour le syndic, en s’appuyant sur le mot « valablement » et sur l’art. 1366 du code civil. Aucun arrêt n’a été trouvé. Pour la copropriété, la LRAR reste donc une voie sûre à l’égard de tous, mais elle coûte plus cher que la LRE. [GRECCO][grecco] · [Décret, art. 64-1][decret]

## 2. Le coût de la lettre recommandée peut-il être imputé au copropriétaire ?

### Principe : charge commune du syndicat

L’art. 10 al. 2 de la loi met à la charge de tous les copropriétaires, selon les tantièmes, les charges « relatives à la conservation, à l’entretien et à l’administration des parties communes ». La notification du PV est une obligation légale du syndic, dans l’intérêt du syndicat : c’est elle qui rend les décisions définitives. [Loi, art. 10 et 42][loi]

L’art. 10-1 déroge à ce principe et liste ce qui est « imputable au seul copropriétaire concerné » :

- a) les frais nécessaires de recouvrement d’une créance justifiée, à compter de la mise en demeure ;
- b) les frais et honoraires du syndic afférents aux prestations effectuées **au profit de ce copropriétaire** ;
- c) les travaux d’intérêt collectif sur parties privatives ;
- d) certaines astreintes administratives.

[Loi, art. 10-1][loi]

La notification du PV n’entre dans aucun de ces cas. Ce n’est pas un recouvrement (a). Ce n’est pas une prestation faite au profit du copropriétaire (b) : le contrat type de syndic range l’« envoi et notification du procès-verbal comportant les décisions prises en assemblée générale aux copropriétaires (opposant ou défaillant) » parmi les prestations du **forfait** (annexe 2, I-4° a). Le même contrat prévoit que « l’envoi des documents afférents aux prestations du forfait donne lieu à remboursement au syndic des frais d’affranchissement ou d’acheminement engagés », c’est-à-dire par le syndicat. La liste des frais imputables au seul copropriétaire (point 9.3) vise la délivrance d’une copie ou d’un extrait de PV « hors notification effectuée en application de l’article 18 du décret » : la notification est expressément exclue des frais imputables. [Décret, annexe 1, points 7.1.5 et 9.3 ; annexe 2, I-4°][decret]

Le contrat type ne lie pas directement un syndic bénévole non rémunéré. Il éclaire néanmoins la qualification retenue par le pouvoir réglementaire : l’affranchissement de la notification est une charge du syndicat.

### Le choix de la voie postale ne change pas la réponse

Le copropriétaire qui demande la voie postale exerce un droit que la loi lui reconnaît « à tout moment et par tout moyen » (art. 42-1 al. 2). Le syndic doit même l’informer des moyens de conserver la voie postale (art. 42-1 al. 3 ; art. 64-2 du décret). Aucun texte n’assortit ce choix d’un coût. La CLCV l’écrit expressément : « Les frais d’envoi postal restent des charges générales réparties entre tous les copropriétaires » et « ne peuvent pas être facturés uniquement à ceux qui conservent l’envoi postal ». [Loi, art. 42-1][loi] · [Décret, art. 64-2][decret] · [CLCV][clcv]

Dans la pratique envisagée, le cas est encore plus net : le copropriétaire qui n’a pas accusé réception d’un courriel n’a rien demandé. La LRAR est la seule notification régulière que le syndic lui adresse. Lui en imputer le coût reviendrait à lui faire payer l’exécution d’une obligation légale du syndic.

### Une résolution d’AG ou une clause du règlement ne suffit pas

- Toute clause contraire aux art. 6 à 37 et 41-1 à 42-1 de la loi, et au décret pris pour leur application, est réputée non écrite. Cela couvre les art. 10, 10-1 et 42-1. [Loi, art. 43][loi]
- La répartition des charges ne se modifie qu’à l’unanimité, sauf exceptions. [Loi, art. 11][loi]
- L’assemblée ne peut pas constater elle-même une faute pour imputer des frais à un copropriétaire : cette appréciation « devait résulter d’une décision judiciaire et non d’une décision de l’assemblée générale ». [Cass. 3e civ., 26 janv. 2000, n° 98-15.900][c2000]
- Des juges du fond annulent les résolutions qui mettent à la charge d’un seul copropriétaire des dépenses hors des cas de l’art. 10-1 (TJ Aix-en-Provence, 17 juin 2025, n° 22/01096 ; TJ Paris, 7 févr. 2025, n° 22/08922, qui traite la liste de l’art. 10-1 comme limitative). Rapporté par [Kohen avocats][kohen-aggrav], non vérifié.

Aucun arrêt trouvé ne traite précisément de l’affranchissement d’une notification de PV. Confiance : élevée que le coût n’est pas imputable, que la voie postale ait été demandée ou non.

**Seule voie d’imputation identifiée :** la LRAR qui constitue une **mise en demeure** dans une procédure de recouvrement de charges impayées (art. 10-1 a, et point 9.1 du contrat type). Elle est sans rapport avec la notification du PV.

## 3. Ce qu’il faut conserver pour prouver la notification

La preuve de la régularité incombe au syndicat, et l’action reste ouverte jusqu’à cinq ans si la notification est irrégulière ou non prouvée. Or les prestataires ne conservent leurs preuves que **un an minimum** (R. 53-2, R. 53-3 ; art. 64-5 et 64-8), et l’expéditeur n’y a accès que pendant un an. Le syndic doit donc **télécharger et archiver lui-même** les preuves, dans les archives du syndicat. [CPCE, art. R. 53-2 et R. 53-3][d2018] · [Décret, art. 64-5 et 64-8][decret]

| Élément à conserver | Pourquoi | Source |
| --- | --- | --- |
| Résolution par résolution, la qualité du destinataire (opposant, défaillant) | Délimite qui devait être notifié. | Note du ticket #100, section 1 |
| Identité du destinataire et, pour les cotitulaires, de chacun | Une notification par titulaire. | Note du ticket #100, section 5 |
| Mode choisi par le copropriétaire et date d’effet de sa demande de voie postale (réception + 8 jours, ou jour de l’AG si mentionnée au PV) | Fixe le mode régulier à la date d’envoi. | [Décret, art. 64-1 et 64-4][decret] |
| Adresse électronique ou postale **notifiée** par le copropriétaire, avec la date et la pièce de la notification ; consentement à la LRE | La notification est valable à la dernière adresse communiquée à cet effet. | [Décret, art. 65][decret] · CPCE, art. L. 100 |
| Contenu exact de l’envoi : PV sans annexes, lettre reproduisant l’art. 42 al. 2, empreinte ou copie du fichier envoyé | Mentions obligatoires ; liste des pièces dans la preuve de dépôt. | [Décret, art. 18 et 64-5 4°][decret] |
| **LRE** : preuve de dépôt (numéro unique, horodatage qualifié), date de transmission de l’avis électronique, preuve de réception ou de refus / non-réclamation | Point de départ = lendemain de l’avis. | [CPCE, art. R. 53-2, R. 53-3][d2018] · [Décret, art. 64, 64-5, 64-6][decret] |
| **LRAR** : numéro de l’envoi, preuve de dépôt, avis de réception ou pli retourné avec la date de première présentation (« avisé et non réclamé ») | Point de départ = lendemain de la première présentation. | [Décret, art. 64-1][decret] |
| Date de tenue de l’AG et date d’envoi | Contrôle du délai d’un mois (art. 42 al. 2). | [Loi, art. 42][42] |
| Date de départ et date de fin calculées du délai de deux mois | Informe l’exécution des travaux (art. 42 al. 3). | [Loi, art. 42][42] |
| Courriel d’information éventuel et accusé du copropriétaire | Élément de fait seulement ; ne fait pas courir le délai. | Section 1 |

## Conséquences pour Agenisator

### Faits sur lesquels repose la conception

1. **Le courriel n’est pas un mode de notification.** L’interface ne doit pas proposer « courriel avec accusé de réception » comme mode qui fait courir le délai. Elle peut l’enregistrer comme envoi d’information, sans calcul de date de forclusion.
2. **Modes valables :** LRE ou procédé d’un prestataire qualifié (principe), LRAR (sur demande du copropriétaire, et admise par le GRECCO dans tous les cas). La remise en main propre et le courriel ne font pas courir le délai.
3. **Pas de champ de refacturation.** L’affranchissement des notifications est une charge commune. L’application ne doit pas proposer d’imputer le coût d’une LRAR ou d’une LRE de notification à un copropriétaire. Si un suivi des dépenses est un jour ajouté, ces frais vont en charges générales.
4. **Date de départ selon le mode.** LRE : lendemain de la transmission de l’avis électronique. LRAR : lendemain de la première présentation. Agenisator peut calculer, à titre indicatif, la date de fin du délai de deux mois à partir de la date saisie, en signalant que le calcul des délais (art. 641 et 642 CPC) n’a pas été vérifié pour cette forclusion.
5. **L’application n’envoie rien.** Elle imprime les lettres ; l’envoi LRE ou LRAR se fait hors de l’application. Le registre ci-dessous est saisi à la main après l’envoi.

### Registre de remise par copropriétaire et par AG

Proposition de données (une entrée par titulaire notifié et par AG ; à valider) :

- `ownerId` et, pour un cotitulaire, l’identifiant du titulaire ; `meetingId`.
- `resolutionIds` sur lesquelles il est opposant ou défaillant (dérivé du registre des votes, figé au moment de la liasse).
- `preferredChannel` du copropriétaire : `electronic` ou `postal`, avec `postalRequestReceivedOn` et `postalRequestEffectiveOn` (art. 64-4). Ces champs vivent sur la fiche copropriétaire, pas sur l’AG, et survivent à la remise à zéro annuelle.
- `notifiedAddress` (électronique ou postale) et `addressNotifiedOn` ; `lreConsentOn` (date du consentement écrit à la LRE).
- `channel` effectivement utilisé : `lre`, `qualified_process`, `lrar`, et, sans effet juridique, `email_info` ou `hand_delivery_info`.
- `sentOn` (date de dépôt ou d’envoi) ; `trackingId` (numéro LRE ou LRAR) ; `provider` (nom du prestataire LRE).
- `startEventOn` : date de transmission de l’avis électronique (LRE) ou de première présentation (LRAR) ; `outcome` : `accepted`, `refused`, `unclaimed`, `returned`, `delivered`.
- `deadlineStart` et `deadlineEnd` calculés, marqués comme indicatifs.
- `contentChecks` : PV sans annexes joint, art. 42 al. 2 reproduit ; référence de la version du modèle de lettre.
- `proofFiles` : noms ou références des preuves archivées hors de l’application (preuve de dépôt, de réception, avis de réception scanné). Agenisator garde localStorage ; il ne doit pas stocker les PDF de preuve eux-mêmes sans décision explicite sur le stockage.
- `note` libre pour le secrétaire.

Le registre doit être exporté dans la sauvegarde JSON. Avertir que les prestataires ne gardent les preuves qu’un an, alors que l’action peut rester ouverte cinq ans.

### Questions ouvertes pour l’utilisateur

1. **Abandonner le courriel comme notification ?** La pratique envisagée rend irrégulière la notification aux copropriétaires qui accusent réception. Options : LRE pour ceux qui ont notifié une adresse électronique et consenti, LRAR pour les autres ; ou LRAR pour tous. Le courriel resterait une copie d’information.
2. **Prestataire LRE.** La copropriété en a-t-elle un ? Le coût et la capacité du prestataire à produire un avis conforme à l’art. 64-6 restent à vérifier.
3. **Adresses et consentements.** Faut-il collecter, lors de la prochaine AG ou par écrit, l’adresse électronique notifiée et le consentement à la LRE de chaque copropriétaire, et les enregistrer dans Agenisator ?
4. **Refacturation.** Confirmer l’abandon de l’imputation du coût de la LRAR, qui expose la résolution ou la pratique à l’annulation.
5. **Preuves.** Où archiver les preuves de dépôt et de réception (dossier du syndicat hors application) ? Agenisator doit-il seulement en garder la référence ?

### Points non vérifiés

- Texte officiel de l’art. L. 100 CPCE sur Légifrance : seul le texte cité par la DGE (2021) a été lu ; une modification postérieure n’est pas exclue.
- Articulation entre le consentement de l’art. L. 100 CPCE et l’art. 42-1 de la loi depuis 2024 : aucune source ne la tranche.
- Version consolidée des art. 43 et 44 eIDAS après le règlement (UE) 2024/1183.
- Décisions sur le courriel ou la remise en main propre du PV : TJ Paris, 2 juillet 2024, n° 23/00062, CA Montpellier, 2 décembre 2025, n° 21/01129, et TJ Tulle (référence incomplète), rapportés par des avocats ou des recherches, non consultés.
- Décisions sur l’imputation de frais hors art. 10-1 (TJ Aix-en-Provence, 17 juin 2025 ; TJ Paris, 7 février 2025) : rapportées par un cabinet d’avocats.
- Aucun arrêt trouvé sur l’imputation de l’affranchissement d’une notification de PV ; la conclusion repose sur les textes, le contrat type et la CLCV.
- Validité d’une LRAR adressée sans demande de voie postale : seule la préconisation du GRECCO.
- Effet, sur le délai, de l’acceptation tardive ou du refus d’une LRE au regard du délai de quinze jours de R. 53-3 : lecture déduite des textes, sans décision.
- Prix d’une LRE qualifiée et liste à jour des prestataires qualifiés : non consultés.

[loi]: https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000880200/2026-10-07
[decret]: https://www.legifrance.gouv.fr/loda/id/JORFTEXT000000305770/2026-10-06
[42]: https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000039329680
[d2025]: https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000053159903
[d2018]: https://www.arcep.fr/fileadmin/cru-1570120300/reprise/textes/decrets/poste/Decret_2018-347-recommande-electronique.pdf
[dge]: https://www.entreprises.gouv.fr/files/files/Publications/2021/Guides/2021-lettre-recommandee-electronique-guide-pratique.pdf
[eidas]: https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:32014R0910
[c2000]: https://juricaf.org/arret/FRANCE-COURDECASSATION-20000126-9815900
[clcv]: https://www.clcv.org/articles/copropriete-la-notification-electronique-devient-la-regle
[sp-pv]: https://www.service-public.gouv.fr/particuliers/vosdroits/F2636
[grecco]: https://www.informationsrapidesdelacopropriete.fr/preconisations-du-grecco/7821-preconisation-grecco-juin-2026
[kohen-delai]: https://kohenavocats.fr/2026/12/04/contester-decision-assemblee-generale-copropriete-premiere-presentation-delai/
[kohen-aggrav]: https://kohenavocats.fr/2026/12/06/clause-aggravation-charges-copropriete-contester-resolution-payer-seul/
