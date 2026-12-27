# opensolryn

Une barre des tâches flottante en verre et des widgets de bureau pour Windows 10 / 11.

Projet libre et indépendant, inspiré des fonctions de [Solryn](https://solryn.net/). Il n'est pas affilié à Solryn et n'en reprend ni le code, ni le logo, ni les images.

## Fonctions

- **Barre flottante** : applications épinglées et ouvertes, en bas, en haut, à gauche ou à droite, masquage automatique possible. Elle remplace la barre des tâches Windows (option).
- **Verre** : 11 matières. Le fond d'écran est réfracté derrière la barre et les widgets.
- **Musique** : pochette, titre et commandes du lecteur en cours (Spotify, navigateur…), animation au rythme du son du PC (aucun micro).
- **Widgets** : musique, météo (Open-Meteo), calendrier avec notes.
- **Lanceur** : recherche dans les applications du menu Démarrer, Microsoft Store compris (`Ctrl+Alt+Espace`).
- **Icônes** : celles de tes applications et de la Corbeille, demandées à Windows.
- **Mises à jour** : vérification dans les réglages, avec les notes de version.

## Installer

Onglet **Actions** du dépôt → dernière « Compilation Windows » réussie → télécharger `opensolryn-windows-x64` (PC Intel ou AMD) ou `opensolryn-windows-arm64` (PC ARM, par ex. Snapdragon), puis lancer le `.exe` ou le `.msi`.
L'installeur n'est pas signé : Windows SmartScreen affiche un avertissement (« Informations complémentaires » → « Exécuter quand même »).

Pour publier une version : onglet **Actions** → **Compilation Windows** → **Run workflow** → écrire le numéro (ex. `0.2.0`) → **Run workflow**. La version, ses installeurs et l'étiquette `v0.2.0` sont créés quand la compilation se termine.

## En cas de problème

- `Ctrl+Alt+Maj+Q` quitte opensolryn et rétablit la barre Windows.
- Si l'application plante, un script de garde rétablit la barre tout seul.
- En dernier recours : Gestionnaire des tâches → « Explorateur Windows » → Redémarrer.

## Limites actuelles

- Les icônes de notification des autres applications ne sont pas affichées (le bouton son ouvre les réglages rapides de Windows).
- Écran principal uniquement.
- Le verre reflète le fond d'écran, pas les fenêtres situées derrière.

## Développer

```bash
npm install
npm start      # hors Windows : mode démonstration
npm test
npm run dist   # installeurs, sous Windows
```
