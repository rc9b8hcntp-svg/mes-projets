# App Launcher

Un lanceur d'applications pour **Windows** et **Mac**, inspiré de la « Suite NCH Software » :
des onglets par catégorie, une liste de logiciels avec un bouton vert **Ouvrir**, une zone
**Tâches présentées**, une recherche, et tout est modifiable.

## Ce que ça fait

- **Onglets** (Populaire, Bureautique, Internet, Utilitaires, Système…) : double-clic sur un onglet pour le renommer, le déplacer ou le supprimer ; bouton **+** pour en créer un.
- **Ouvrir** un logiciel, un dossier ou un site web. Cliquer sur le nom fait la même chose.
- **Ajouter un logiciel** : bouton en bas à gauche (ou `Ctrl/Cmd + N`), ou **glisser un programme dans la fenêtre**. Le nom et l'icône sont repris automatiquement.
- **Modifier** : nom, description, chemin, options de lancement, catégorie, tâche présentée.
- **Tâches présentées** : donne un texte (ex. « Convertir une image ») à un logiciel et il apparaît dans la zone du bas avec un lien Ouvrir.
- **Recherche** (`Ctrl/Cmd + F`) dans toutes les catégories ; `Entrée` ouvre le résultat s'il est unique.
- **Importer / exporter** la liste (fichier `.json`) pour la sauvegarder ou la copier sur un autre PC.
- **Rechercher les mises à jour** via les releases GitHub du dépôt.
- **Icônes automatiques** : celle du logiciel (Windows et Mac), ou la favicon du site pour un lien web (récupérée une fois via le service de favicons de Google, puis gardée sur le disque).
- Thème clair ou sombre automatique.

La liste est enregistrée dans le dossier de données de l'appli (`launcher.json`).
Au premier lancement, elle est remplie avec des logiciels déjà présents sur la machine (Windows ou Mac).

## Lancer en local

```bash
npm install
npm start
```

## Fabriquer les installeurs (comme Mes Devoirs)

Tout se fait sur GitHub, rien à installer :

1. Mets les fichiers dans le dépôt.
2. Onglet **Actions** → **Construire App Launcher (Windows + macOS)** → **Run workflow**
   (numéro de version et notes facultatifs).
3. Les installeurs apparaissent dans **Releases** :
   - Windows : `AppLauncher-<version>-x64.msi`, `-ia32.msi`, `-arm64.msi`
   - Mac : `AppLauncher-<version>-arm64.dmg` (Apple Silicon), `-x64.dmg` (Intel)

Les `.dmg` sont signés « ad hoc » (sans compte Apple Developer). Au premier lancement sur Mac :
clic droit sur l'app → **Ouvrir**.

En local : `npm run dist` (Windows) ou `npm run dist:mac` (Mac).

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `main.js` | Fenêtre, enregistrement de la liste, lancement des logiciels, icônes, import/export, mises à jour |
| `preload.js` | Pont sécurisé entre la fenêtre et `main.js` |
| `defaults.js` | Liste de départ (Windows / Mac) |
| `src/` | Interface (`index.html`, `style.css`, `renderer.js`) |
| `build/` | Icône (dessinée par `make-icon.js`), signature Mac |
| `.github/workflows/main.yml` | Construction des `.msi` et `.dmg` + release |
