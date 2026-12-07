'use strict';
// Liste de départ : quelques logiciels et sites déjà présents sur la machine.
// L'utilisateur peut tout modifier, supprimer ou compléter dans l'appli.

function defaultState(platform) {
  const categories = [
    { id: 'populaire', name: 'Populaire' },
    { id: 'bureautique', name: 'Bureautique' },
    { id: 'internet', name: 'Internet' },
    { id: 'utilitaires', name: 'Utilitaires' },
    { id: 'systeme', name: 'Système' },
  ];
  const apps = [];
  const add = (category, name, description, target, task) => {
    apps.push({ id: 'd' + (apps.length + 1), name, description, target, args: '', category, task: task || '' });
  };

  if (platform === 'win32') {
    add('populaire', 'Explorateur de fichiers', 'Parcourez vos dossiers, copiez, déplacez et retrouvez tous vos fichiers.', 'explorer.exe', 'Parcourir mes fichiers et dossiers');
    add('populaire', 'Calculatrice', 'Calculs simples, scientifiques ou conversions d\'unités.', 'calc.exe', 'Faire un calcul rapide');
    add('populaire', 'Bloc-notes', 'Éditeur de texte simple pour prendre une note ou lire un fichier .txt.', 'notepad.exe', 'Prendre une note');
    add('populaire', 'Paint', 'Dessinez, annotez et retouchez rapidement une image.', 'mspaint.exe');
    add('populaire', 'Outil Capture d\'écran', 'Capturez tout l\'écran ou seulement une partie, puis annotez-la.', 'snippingtool.exe', 'Capturer une partie de l\'écran');
    add('bureautique', 'Bloc-notes', 'Éditeur de texte simple pour prendre une note ou lire un fichier .txt.', 'notepad.exe');
    add('bureautique', 'Paint', 'Dessinez, annotez et retouchez rapidement une image.', 'mspaint.exe');
    add('bureautique', 'Table des caractères', 'Retrouvez et copiez un symbole ou un caractère spécial.', 'charmap.exe');
    add('internet', 'Google', 'Moteur de recherche : trouvez n\'importe quoi sur le web.', 'https://www.google.com');
    add('internet', 'YouTube', 'Regardez des vidéos : tutoriels, musique, documentaires…', 'https://www.youtube.com');
    add('internet', 'Wikipédia', 'L\'encyclopédie libre en français.', 'https://fr.wikipedia.org');
    add('utilitaires', 'Gestionnaire des tâches', 'Voyez ce qui ralentit l\'ordinateur et fermez un programme bloqué.', 'taskmgr.exe');
    add('utilitaires', 'Invite de commandes', 'Exécutez des commandes Windows en mode texte.', 'cmd.exe');
    add('utilitaires', 'PowerShell', 'Console avancée pour automatiser et administrer Windows.', 'powershell.exe');
    add('systeme', 'Paramètres Windows', 'Affichage, réseau, comptes, mises à jour et personnalisation.', 'ms-settings:');
    add('systeme', 'Panneau de configuration', 'Les réglages classiques de Windows : programmes, son, imprimantes.', 'control.exe');
    add('systeme', 'Gestion de l\'ordinateur', 'Disques, services, utilisateurs et journaux d\'événements.', 'compmgmt.msc');
    add('systeme', 'Gestionnaire de périphériques', 'Contrôlez les pilotes et le matériel installé.', 'devmgmt.msc');
    add('systeme', 'Informations système', 'Détails complets sur votre PC : processeur, mémoire, système.', 'msinfo32.exe');
  } else if (platform === 'darwin') {
    add('populaire', 'Finder', 'Parcourez vos dossiers, copiez, déplacez et retrouvez tous vos fichiers.', '/System/Library/CoreServices/Finder.app', 'Parcourir mes fichiers et dossiers');
    add('populaire', 'Safari', 'Le navigateur web d\'Apple.', 'Safari', 'Aller sur internet');
    add('populaire', 'Calculette', 'Calculs simples, scientifiques ou de programmeur.', 'Calculator', 'Faire un calcul rapide');
    add('populaire', 'Notes', 'Prenez des notes, faites des listes et gardez-les synchronisées.', 'Notes', 'Prendre une note');
    add('populaire', 'Aperçu', 'Ouvrez, annotez et convertissez images et PDF.', 'Preview');
    add('bureautique', 'TextEdit', 'Éditeur de texte simple et texte enrichi.', 'TextEdit');
    add('bureautique', 'Calendrier', 'Gérez vos rendez-vous et vos rappels.', 'Calendar');
    add('bureautique', 'Mail', 'Lisez et écrivez vos e-mails.', 'Mail');
    add('internet', 'Google', 'Moteur de recherche : trouvez n\'importe quoi sur le web.', 'https://www.google.com');
    add('internet', 'YouTube', 'Regardez des vidéos : tutoriels, musique, documentaires…', 'https://www.youtube.com');
    add('internet', 'Wikipédia', 'L\'encyclopédie libre en français.', 'https://fr.wikipedia.org');
    add('utilitaires', 'Moniteur d\'activité', 'Voyez ce qui ralentit le Mac et quittez un programme bloqué.', 'Activity Monitor');
    add('utilitaires', 'Terminal', 'Exécutez des commandes en mode texte.', 'Terminal');
    add('utilitaires', 'Utilitaire de disque', 'Vérifiez, réparez et formatez vos disques.', 'Disk Utility');
    add('systeme', 'Réglages Système', 'Affichage, réseau, comptes, mises à jour et personnalisation.', 'System Settings');
  } else {
    add('internet', 'Google', 'Moteur de recherche : trouvez n\'importe quoi sur le web.', 'https://www.google.com');
    add('internet', 'Wikipédia', 'L\'encyclopédie libre en français.', 'https://fr.wikipedia.org');
  }
  return { version: 1, categories, apps };
}

module.exports = { defaultState };
