/**
 * Perfect Dental — réception des demandes de rendez-vous dans Google Sheets.
 * =========================================================================
 * À coller dans Extensions ▸ Apps Script d'une feuille Google Sheets,
 * puis à déployer en « Application web ». Voir README.md, section
 * « Recevoir les demandes dans Google Sheets » pour la marche à suivre.
 *
 * Le script n'envoie aucun e-mail : tout se consulte dans la feuille, et le
 * numéro de téléphone du demandeur y figure. Il ne demande donc que l'accès
 * à la feuille de calcul — l'écran d'autorisation de Google est d'autant
 * plus léger, sans permission d'envoi de courrier.
 */

/* ----------------------------------------------------------- réglages ---- */

/** Nom de l'onglet. Créé automatiquement s'il n'existe pas. */
var FEUILLE = 'Demandes';

/** Fuseau horaire utilisé pour l'horodatage. */
var FUSEAU = 'Africa/Casablanca';

/**
 * Nombre maximal de demandes acceptées par journée. Au-delà, le formulaire
 * refuse poliment et renvoie le visiteur au lendemain. Le compteur repart de
 * zéro à chaque nouveau jour : il n'y a rien à remettre à zéro à la main.
 */
var MAX_PAR_JOUR = 10;

/** Numéro donné quand la journée est complète. */
var TELEPHONE = '05 23 28 59 97';

/** Propriété où sont rangés le jour en cours et son compteur de références. */
var CLE_COMPTEUR = 'compteurJour';

var COLONNES =['Horodatage', 'Réf.', 'Nom', 'Téléphone',
                'Motif', 'Message', 'Statut', 'Notes'];

/** Indices (1 = A) déduits de COLONNES, pour ne rien décaler à la main. */
var COL_MESSAGE = COLONNES.indexOf('Message') + 1;
var COL_STATUT  = COLONNES.indexOf('Statut') + 1;
var COL_NOTES   = COLONNES.indexOf('Notes') + 1;

/** Choix proposés dans la colonne « Statut » (menu déroulant). */
var STATUTS = ['Nouveau', 'Contacté', 'RDV fixé', 'Honoré', 'Annulé'];

/** Largeur des colonnes, dans le même ordre que COLONNES. */
var LARGEURS = [150, 100, 180, 150, 170, 400, 120, 240];

/* -------------------------------------------------------------- point d'entrée */

function doPost(e) {
  var data = lireCorps(e);

  // Pot de miel : rempli = robot. On répond « ok » sans rien enregistrer,
  // pour ne pas lui apprendre qu'il a été filtré.
  if (data.website) return reponse({ ok: true });

  var erreurs = valider(data);
  if (erreurs.length) return reponse({ ok: false, message: erreurs.join(' ') });

  // Le verrou n'est pris qu'ici : ni un robot ni un formulaire mal rempli ne
  // doivent faire patienter une vraie demande. Il sérialise les écritures —
  // sans lui, deux demandes simultanées viseraient la même ligne, et pourraient
  // toutes deux passer la dernière place du jour.
  var verrou = LockService.getScriptLock();
  try {
    verrou.waitLock(20000);
  } catch (err) {
    return reponse({ ok: false, message: 'Serveur occupé, réessayez.' });
  }

  try {
    var feuille = obtenirFeuille();

    // Au-delà des places du jour, la demande n'est PAS refusée : elle est
    // enregistrée comme les autres et signalée dans la colonne Notes comme
    // étant à traiter le lendemain. Une demande perdue est bien pire qu'une
    // demande en trop.
    // Un seul instant de référence pour le quota, la référence et l'horodatage :
    // les trois parlent forcément de la même journée, même à minuit pile.
    var maintenant = new Date();
    var reporte = demandesDuJour(maintenant) >= MAX_PAR_JOUR;
    var ref = nouvelleRef(maintenant);

    feuille.appendRow([
      // Une vraie date, pas du texte : selon la langue du classeur, Google
      // relisait « 06/08 » comme le 8 juin. Une date n'a pas cette ambiguïté.
      maintenant,
      ref,
      nettoyer(data.name),
      nettoyer(data.phone),
      nettoyer(data.reason),
      nettoyer(data.message),
      STATUTS[0],
      reporte ? noteReport(maintenant) : ''
    ]);

    // La mise en forme n'est PAS refaite ici : elle coûte une quinzaine
    // d'appels à l'API Sheets, soit plusieurs secondes ajoutées à chaque
    // demande. Elle est appliquée une seule fois, sur toute la hauteur de
    // la feuille, quand l'onglet est créé (voir obtenirFeuille).
    return reponse({ ok: true, ref: ref, reporte: reporte });

  } catch (err) {
    console.error(err);
    return reponse({ ok: false, message: 'Erreur serveur : ' + err });
  } finally {
    verrou.releaseLock();
  }
}

/**
 * État du quota du jour. Le site l'interroge en arrière-plan à l'ouverture de
 * la page contact : si la journée est déjà complète, il le dit AVANT que le
 * visiteur remplisse le formulaire, au lieu de le lui apprendre après l'envoi.
 * Ouvrir l'URL /exec dans un navigateur affiche donc aussi l'état du jour.
 */
function doGet() {
  // Ne touche pas à la feuille : la réponse est immédiate, et une feuille
  // momentanément inaccessible n'empêche pas la page contact de s'afficher.
  var restant = MAX_PAR_JOUR - demandesDuJour();
  if (restant < 0) restant = 0;
  return reponse({
    ok: true,
    max: MAX_PAR_JOUR,
    restant: restant,
    message: restant > 0
      ? 'Perfect Dental — le point de réception fonctionne. ' + restant + ' demande(s) encore possible(s) aujourd\'hui.'
      : messageJourneeRemplie()
  });
}

/**
 * Annonce affichée quand les places du jour sont prises. Ce n'est pas un
 * refus : le formulaire reste ouvert, la demande partira pour le lendemain.
 */
function messageJourneeRemplie() {
  return 'Les ' + MAX_PAR_JOUR + ' rendez-vous d\'aujourd\'hui sont déjà pris. '
       + 'Vous pouvez tout de même envoyer votre demande : elle sera traitée demain. '
       + 'Pour une urgence, appelez-nous au ' + TELEPHONE + '.';
}

/** Mention portée dans la colonne Notes d'une demande reçue hors quota. */
function noteReport(date) {
  var demain = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  return 'Au-delà des ' + MAX_PAR_JOUR + ' du jour — à rappeler le '
       + Utilities.formatDate(demain, FUSEAU, 'dd/MM/yyyy') + '.';
}

/* ------------------------------------------------------------- utilitaires */

/**
 * Le formulaire envoie du JSON en text/plain : ce type de requête évite le
 * pré-vol CORS, qu'Apps Script ne sait pas traiter. On accepte aussi les
 * champs de formulaire classiques, au cas où.
 */
function lireCorps(e) {
  if (e && e.postData && e.postData.contents) {
    try {
      return JSON.parse(e.postData.contents);
    } catch (err) {
      // pas du JSON : on retombe sur les paramètres
    }
  }
  return (e && e.parameter) ? e.parameter : {};
}

function valider(data) {
  var erreurs = [];
  var nom = nettoyer(data.name);
  var tel = nettoyer(data.phone);

  if (nom.length < 2) erreurs.push('Nom manquant.');
  // Le téléphone est désormais le seul moyen de rappeler : il est obligatoire.
  if (tel.replace(/\D/g, '').length < 8) erreurs.push('Téléphone invalide.');
  return erreurs;
}

/** Coupe les valeurs trop longues et neutralise les formules (=, +, -, @). */
function nettoyer(valeur) {
  var texte = String(valeur == null ? '' : valeur).slice(0, 2000).trim();
  return /^[=+\-@]/.test(texte) ? "'" + texte : texte;
}

/**
 * Nombre de demandes déjà enregistrées aujourd'hui.
 *
 * Le compte est tenu dans les propriétés du script, PAS en relisant la colonne
 * Horodatage. Une version précédente relisait la feuille et se trompait
 * systématiquement : le classeur étant en anglais, Google interprétait
 * « 06/08/2026 » comme le 8 juin et non le 6 août, si bien qu'aucune ligne ne
 * correspondait jamais au jour courant — le compte restait à zéro et le quota
 * ne se déclenchait pas.
 *
 * C'est le même compteur que celui des références (une référence par demande,
 * remis à zéro chaque matin) : il n'y a donc rien à tenir à jour en double.
 */
function demandesDuJour(date) {
  return compteurDuJour(PropertiesService.getScriptProperties(), date);
}

/**
 * Référence de la demande. La numérotation repart de PD-0001 chaque jour : le
 * numéro dit donc aussi combien de demandes sont arrivées dans la journée.
 *
 * Jour et compteur tiennent dans une seule propriété : au changement de date,
 * le compteur repart de 1 tout seul, sans propriété à nettoyer derrière.
 * Une référence n'est donc unique qu'au sein d'une journée — c'est la colonne
 * Horodatage qui achève de l'identifier.
 */
function nouvelleRef(date) {
  var props = PropertiesService.getScriptProperties();
  var aujourdhui = Utilities.formatDate(date || new Date(), FUSEAU, 'dd/MM/yyyy');

  var etat = {};
  try { etat = JSON.parse(props.getProperty(CLE_COMPTEUR) || '{}'); } catch (err) { /* propriété abîmée */ }

  var n = (etat && etat.jour === aujourdhui) ? Number(etat.n || 0) + 1 : 1;
  props.setProperty(CLE_COMPTEUR, JSON.stringify({ jour: aujourdhui, n: n }));

  return 'PD-' + Utilities.formatString('%04d', n);
}

function obtenirFeuille() {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName(FEUILLE);
  var neuve = false;

  if (!feuille) {
    feuille = classeur.insertSheet(FEUILLE);
    neuve = true;
  }
  if (feuille.getLastRow() === 0) {
    feuille.appendRow(COLONNES);
    neuve = true;
  }
  // Une seule fois : ensuite chaque demande n'écrit plus qu'une ligne.
  if (neuve) habiller(feuille);
  return feuille;
}

/**
 * Mise en forme : en-tête figé, filtre, largeurs, menu déroulant Statut.
 * Appliquée sur TOUTE la hauteur de la feuille, pas seulement sur les lignes
 * déjà remplies : les demandes suivantes héritent du format sans qu'il faille
 * repasser derrière elles.
 */
function habiller(feuille) {
  var nbCol = COLONNES.length;

  var entete = feuille.getRange(1, 1, 1, nbCol);
  entete.setFontWeight('bold')
        .setBackground('#0C4A6E')
        .setFontColor('#FFFFFF')
        .setVerticalAlignment('middle');
  feuille.setRowHeight(1, 34);
  if (feuille.getFrozenRows() < 1) feuille.setFrozenRows(1);

  for (var i = 0; i < LARGEURS.length; i++) {
    feuille.setColumnWidth(i + 1, LARGEURS[i]);
  }

  // toute la grille, moins la ligne d'en-tête
  var lignes = feuille.getMaxRows() - 1;
  if (lignes < 1) return;

  // Horodatage : format imposé, sinon un classeur en anglais afficherait
  // 8/6/2026 pour le 6 août.
  feuille.getRange(2, 1, lignes, 1).setNumberFormat('dd/MM/yyyy HH:mm');

  // Message et Notes : retour à la ligne plutôt qu'un texte qui déborde
  feuille.getRange(2, COL_MESSAGE, lignes, 1).setWrap(true);
  feuille.getRange(2, COL_NOTES, lignes, 1).setWrap(true);
  feuille.getRange(2, 1, lignes, nbCol).setVerticalAlignment('top');

  var regle = SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUTS, true)
    .setAllowInvalid(false)
    .build();
  feuille.getRange(2, COL_STATUT, lignes, 1).setDataValidation(regle);

  // Une ligne « Nouveau » ressort en jaune pâle tant qu'elle n'est pas traitée
  var plage = feuille.getRange(2, 1, lignes, nbCol);
  var lettreStatut = String.fromCharCode(64 + COL_STATUT); // 7 -> 'G'
  var regleCouleur = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$' + lettreStatut + '2="' + STATUTS[0] + '"')
    .setBackground('#FFF7E0')
    .setRanges([plage])
    .build();
  feuille.setConditionalFormatRules([regleCouleur]);

  if (!feuille.getFilter()) {
    feuille.getRange(1, 1, feuille.getMaxRows(), nbCol).createFilter();
  }
}

function reponse(objet) {
  return ContentService
    .createTextOutput(JSON.stringify(objet))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * À lancer une fois depuis l'éditeur (menu ▸ Exécuter) pour créer l'onglet
 * et sa mise en forme sans attendre la première vraie demande.
 */
function initialiser() {
  habiller(obtenirFeuille());
}

/* ------------------------------------------------------- remise à zéro ----
 *
 * Deux jeux de fonctions pour le même travail :
 *
 *  • resetNumerotation / resetTout : AUCUNE boîte de dialogue. Ce sont celles
 *    à lancer depuis l'éditeur (▷ Run). Le résultat s'écrit dans le journal
 *    d'exécution, en bas.
 *
 *  • remettreNumerotation / viderLesDemandes : les mêmes, précédées d'une
 *    demande de confirmation. Elles sont faites pour le menu « Perfect Dental »
 *    de la feuille, pas pour l'éditeur.
 *
 * La distinction n'est pas cosmétique : une ui.alert() déclenchée depuis
 * l'éditeur s'affiche dans l'onglet de la feuille. Si celui-ci n'est pas
 * ouvert devant vous, personne ne répond, l'exécution reste bloquée et Google
 * l'arrête au bout de six minutes sur « Exceeded maximum execution time ».
 * ------------------------------------------------------------------------ */

/** Remise à zéro de la numérotation, sans rien demander. Pour l'éditeur. */
function resetNumerotation() {
  var props = PropertiesService.getScriptProperties();
  var actuel = compteurDuJour(props);

  props.deleteProperty(CLE_COMPTEUR);
  props.deleteProperty('compteur'); // ancienne clé, d'avant la remise à zéro quotidienne

  // Ce compteur sert aussi de quota du jour : le remettre à zéro rouvre donc
  // les places de la journée. C'est voulu — c'est le seul moyen de rouvrir
  // une journée déclarée pleine par erreur.
  var message = (actuel === 0)
    ? 'La numérotation était déjà à zéro. Prochaine référence : PD-0001, et '
      + MAX_PAR_JOUR + ' places libres aujourd\'hui.'
    : 'Numérotation remise à zéro (elle était à PD-' + Utilities.formatString('%04d', actuel)
      + '). Prochaine référence : PD-0001, et les ' + MAX_PAR_JOUR
      + ' places du jour sont de nouveau libres.';
  Logger.log(message);
  return message;
}

/** Dernier numéro attribué aujourd'hui, 0 si la journée n'a rien reçu. */
function compteurDuJour(props, date) {
  var etat = {};
  try { etat = JSON.parse(props.getProperty(CLE_COMPTEUR) || '{}'); } catch (err) { /* propriété abîmée */ }
  var jour = Utilities.formatDate(date || new Date(), FUSEAU, 'dd/MM/yyyy');
  return (etat && etat.jour === jour) ? Number(etat.n || 0) : 0;
}

/** Efface les demandes ET la numérotation, sans rien demander. Pour l'éditeur. */
function resetTout() {
  var feuille = obtenirFeuille();
  var nb = Math.max(0, feuille.getLastRow() - 1);
  if (nb > 0) {
    feuille.getRange(2, 1, feuille.getMaxRows() - 1, COLONNES.length).clearContent();
  }
  var message = nb + ' demande(s) effacée(s). ' + resetNumerotation();
  Logger.log(message);
  return message;
}

/**
 * Menu « Perfect Dental » dans la feuille. Google l'ajoute tout seul à
 * l'ouverture du classeur : rien à lancer pour l'installer.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Perfect Dental')
    .addItem('Vider toutes les demandes…', 'viderLesDemandes')
    .addItem('Repartir de la référence PD-0001…', 'remettreNumerotation')
    .addToUi();
}

/**
 * État réel du script, à lancer depuis l'éditeur (menu déroulant des fonctions
 * ▸ Exécuter) quand quelque chose ne correspond pas à ce qu'on attend. Le
 * résultat s'affiche dans le « Journal d'exécution », en bas de l'éditeur.
 *
 * N'utilise ni SpreadsheetApp.getUi() ni de boîte de dialogue : elle doit
 * pouvoir tourner même quand le menu personnalisé n'apparaît pas.
 */
function etatDuScript() {
  var service = PropertiesService.getScriptProperties();
  var feuille = obtenirFeuille();
  var dejaPrises = demandesDuJour();
  var etat = {
    classeur: SpreadsheetApp.getActiveSpreadsheet().getName(),
    onglet: feuille.getName(),
    lignesRemplies: Math.max(0, feuille.getLastRow() - 1),
    demandesAujourdhui: dejaPrises,
    maxParJour: MAX_PAR_JOUR,
    placesRestantes: Math.max(0, MAX_PAR_JOUR - dejaPrises),
    prochaineDemandeReportee: dejaPrises >= MAX_PAR_JOUR,
    prochaineReference: 'PD-' + Utilities.formatString('%04d', compteurDuJour(service) + 1),
    toutesLesProprietes: service.getProperties()
  };
  Logger.log(JSON.stringify(etat, null, 2));
  return etat;
}

/**
 * Remet le compteur de références à zéro : la prochaine demande sera PD-0001.
 *
 * Ce compteur ne vit PAS dans la feuille mais dans les propriétés du script —
 * c'est ce qui lui permet de rester unique même après un tri ou la suppression
 * d'une ligne. Conséquence : effacer les lignes à la main ne le remet pas à
 * zéro, il faut passer par ici.
 */
function remettreNumerotation() {
  var ui = SpreadsheetApp.getUi();
  var actuel = compteurDuJour(PropertiesService.getScriptProperties());

  if (actuel === 0) {
    ui.alert('Perfect Dental', 'La numérotation est déjà à zéro : la prochaine demande sera PD-0001.', ui.ButtonSet.OK);
    return;
  }

  var choix = ui.alert(
    'Repartir de PD-0001 ?',
    'La dernière référence attribuée aujourd\'hui est PD-' + Utilities.formatString('%04d', actuel) + '.\n\n'
      + 'La prochaine demande repartira de PD-0001. À noter : la numérotation '
      + 'repart déjà toute seule chaque matin — cette remise à zéro ne sert que '
      + 'pour repartir de zéro en cours de journée.\n\nContinuer ?',
    ui.ButtonSet.YES_NO
  );
  if (choix !== ui.Button.YES) return;

  ui.alert('Perfect Dental', resetNumerotation(), ui.ButtonSet.OK);
}

/**
 * Efface toutes les demandes et repart de PD-0001.
 *
 * ATTENTION : les lignes effacées ne sont pas récupérables depuis le script.
 * Seul le contenu est retiré — l'en-tête, les largeurs, le menu « Statut » et
 * les couleurs restent en place, prêts pour les prochaines demandes.
 *
 * Le quota du jour repart lui aussi de zéro, puisqu'il se compte à partir des
 * lignes présentes dans la feuille.
 */
function viderLesDemandes() {
  var ui = SpreadsheetApp.getUi();
  var feuille = obtenirFeuille();
  var nb = Math.max(0, feuille.getLastRow() - 1);

  // Feuille déjà vidée à la main : il reste tout de même le compteur de
  // références à remettre à zéro, sinon la prochaine demande reprend la
  // numérotation là où elle s'était arrêtée.
  if (nb === 0) {
    remettreNumerotation();
    return;
  }

  // Nommé « choix » et non « reponse » : reponse() est déjà la fonction qui
  // fabrique les réponses HTTP, la masquer ici prêterait à confusion.
  var choix = ui.alert(
    'Vider toutes les demandes ?',
    'Les ' + nb + ' demande(s) enregistrées vont être effacées et la numérotation '
      + 'repartira à PD-0001.\n\nCette action est définitive. Continuer ?',
    ui.ButtonSet.YES_NO
  );
  if (choix !== ui.Button.YES) return;

  // clearContent plutôt que deleteRows : la mise en forme posée une fois pour
  // toutes par habiller() survit, les demandes suivantes en héritent encore.
  ui.alert('Perfect Dental', resetTout(), ui.ButtonSet.OK);
}
