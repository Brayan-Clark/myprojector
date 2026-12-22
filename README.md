# MyProjector

Logiciel de projection pour les cultes : chants, versets bibliques, méditations,
documents, vidéos et diapos Markdown, sur un second écran.

Construit avec **Tauri 2 + React 19 + TypeScript**. Cible principale : **Linux**
(WebKitGTK) ; Windows et macOS sont construits par la CI.

---

## Documentation

Guides du projet

| Document | Quand l'ouvrir |
|---|---|
| [docs/EVENEMENTS.md](docs/EVENEMENTS.md) | Conférences bibliques, vidéos missionnaires, horaires, playbacks, annonces et régie |
| [docs/PREPARATION.md](docs/PREPARATION.md) | Vérifier et transférer un culte, configurer la télécommande et OBS |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Comprendre comment l'application est faite, où vivent les données, pourquoi certains choix bizarres sont volontaires |
| [docs/RELEASE.md](docs/RELEASE.md) | Publier une nouvelle version, gérer les clés de signature et la mise à jour automatique |
| [docs/BIBLIOTHEQUE.md](docs/BIBLIOTHEQUE.md) | Ajouter ou corriger des contenus téléchargeables (documents, audio, Mofon'aina) |
| [CHANGELOG.md](CHANGELOG.md) | Savoir ce qui a changé d'une version à l'autre |
| [docs/CULTE.md](docs/CULTE.md) | Toucher à l'agenda, au format de culte enregistré, aux déroulés ou à la préparation du sabbat |
| [docs/DEPANNAGE.md](docs/DEPANNAGE.md) | Quelque chose ne marche pas sur une machine d'utilisateur |

---

## Fonctionnalités

**Contenus**
- Bible avec recherche par référence (`Jean 3:16`, `1Jao.3.16`, `Gen 1`) **ou
  par mot et par phrase** (`"fitiavana lehibe"`), accents et majuscules ignorés
- Bible multilingue : le même verset dans deux versions ou plus, à l'écran
- Recueils de chants, recherche plein texte et par numéro
- Agenda (ordre du culte) : chants, versets, textes libres, Markdown, images,
  vidéos, audio, PDF, YouTube, liens web
- Bibliothèque téléchargeable : documents PDF, playbacks des cantiques,
  méditations Mofon'aina — **tout est optionnel**, rien n'est imposé

**Projection**
- Fenêtre de projection indépendante, plein écran sur le second moniteur
- Aperçu opérateur, horloge, bandeau défilant, écran noir / blanc, masquage
- Fonds image ou vidéo (lecture automatique en boucle), avec réglage de la
  luminosité, du flou et d'un voile pour que le texte reste lisible
- Entête de projection configurable (position, taille, police, couleur)
- Transitions entre diapos : fondu, fondu au noir, glissements, zoom, flou
- Thèmes : enregistrer une apparence complète sous un nom, la rappeler d'un clic
- Alerte quand une diapo déborde de l'écran, avec ajustement en un clic
- Écran retour pour l'estrade : strophe en cours, suivante, horloge, chronomètre
- Annonces défilantes sur l'écran d'accueil, avant le culte
- Découpage automatique des diapos trop longues

Ces trois derniers sont **désactivés par défaut** : rien ne s'ouvre et rien ne
change tant que vous ne l'avez pas demandé.
- 32 familles de polices embarquées — elles fonctionnent **hors ligne**
- Caméra en arrière-plan
- Audio associé : playback d'un cantique, chapitre de la Bible malgache

**Autour**
- Colonnes redimensionnables au glisser-déposer (double-clic pour réinitialiser)
- Prochaine diapo en aperçu, et saut direct en tapant un numéro
- Télécommande depuis un téléphone sur le même réseau Wi-Fi
- Historique des chants projetés, sauvegarde du profil
- Check système (codecs, écrans, serveur média, espace disque)
- Mise à jour proposée automatiquement, jamais imposée

Raccourcis clavier : dans l'application, **Bibliothèque → Raccourcis**.

---

## Démarrer

### Prérequis

- [Node.js](https://nodejs.org/) LTS
- [Rust](https://www.rust-lang.org/) via rustup
- Sur Debian / Ubuntu / Linux Mint :

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libappindicator3-dev librsvg2-dev patchelf \
  gstreamer1.0-libav gstreamer1.0-plugins-good gstreamer1.0-plugins-bad
```

`gstreamer1.0-libav` fournit un décodeur logiciel H.264. **Bibliothèque → Diagnostic** teste un extrait local directement dans le lecteur. Voir [docs/DEPANNAGE.md](docs/DEPANNAGE.md).

Pour rechercher et télécharger des vidéos, installez la version portable de [yt-dlp](https://github.com/yt-dlp/yt-dlp) dans **Agenda → + → YouTube**. Elle est indépendante du système. Certains téléchargements nécessitent FFmpeg et un moteur JavaScript (Deno ou Node.js récent). La lecture en ligne par lien reste indépendante de ces outils. Voir le [guide de préparation](docs/PREPARATION.md).

### Développer

```bash
npm install
npm run tauri dev
```

### Tester

```bash
npm test                 # une fois
npm run test:watch       # en continu pendant le développement
npm run test:browser     # interface dans un onglet Chrome ou Chromium sans fenêtre
```

Le test navigateur démarre Vite sur l’interface locale et utilise un navigateur déjà installé avec Playwright Core. Définissez `CHROME_PATH` si l’exécutable est ailleurs. Il utilise un profil temporaire et des données fictives. Aucun serveur Tauri ni build de production ne sont nécessaires. Les commandes natives et les catalogues distants sont simulés. Le test couvre les playbacks, les thèmes, les conférences, le chargement à la demande, les ressources malgaches, l’import de diapositives et la réception depuis Adventools. Il reste distinct de la commande de CI.

Les tests de `npm test` portent sur les modules purs de `src/lib` — découpage des diapos,
références bibliques, carte audio de la Bible, déroulés de culte, conversion
des leçons. Ils tournent en CI **avant** la construction et bloquent la
publication. Voir [docs/CULTE.md](docs/CULTE.md) § 6 pour ce qu'ils
verrouillent et pourquoi.

### Construire localement

```bash
npm run build:app        # .deb, .rpm et AppImage dans src-tauri/target/release/bundle/
```

Pas `npm run tauri build` directement : depuis la mise en place des mises à
jour, tauri exige la clé privée de signature. `build:app` la fournit
automatiquement depuis `~/.myprojector-keys/`.

### Publier une version

```bash
npm run release 0.2.0    # versionne, tag, pousse → la CI construit les 3 systèmes
```

Détails complets, y compris les clés de signature :
[docs/RELEASE.md](docs/RELEASE.md).

---

## Organisation du dépôt

```
src/                    Interface React
  components/           Composants d'écran
    library/            Bibliothèque plein écran (une section par fichier)
  lib/                  Logique pure et ponts vers Rust
  data/                 Données embarquées (carte audio de la Bible)
src-tauri/
  src/lib.rs            Tout le backend Rust : commandes, serveur média, télécommande
  data/                 Bibles et recueils livrés avec l'application
  capabilities/         Permissions Tauri (à élargir avec parcimonie)
  tauri.conf.json       Configuration, CSP, bundle, mise à jour
scripts/release.mjs     Script de publication
.github/workflows/      Construction multi-plateforme
docs/                   Cette documentation
```

---

## Licence

Usage communautaire et ecclésial.

## Voix de lecture

Dans **Bibliothèque → Voix**, filtrez par langue et par moteur. La recherche locale
porte aussi sur le nom du fournisseur. Pour explorer d’autres dépôts publics,
saisissez un terme tel que `piper` ou un identifiant comme
`elloza/mms-tts-mlg-onnx`, puis cliquez sur **Chercher sur Hugging Face**.

Cliquez sur **Télécharger**, écoutez un essai, puis choisissez **Utiliser**.
Cette voix devient la voix générale. Dans l’aperçu de projection, le menu à côté
de **Lire** permet de choisir une autre voix et son locuteur pour le contenu en
cours. **Auto** reprend la détection pour ce contenu sans effacer les choix.
Les voix locales de la langue détectée sont proposées avant les voix du système.
La détection utilise la traduction biblique connue, puis les mots du texte
(français, malgache, espagnol ou anglais). Sur un texte ambigu, la langue du
poste sert de repli.

**Retenir** enregistre le choix sur ce poste. Un choix temporaire est prioritaire,
puis viennent les préférences du contenu ou chapitre, du recueil ou livre, de la
version biblique et de la langue, puis la voix générale. Utilisez la croix à côté
d’une préférence pour l’oublier. Une lecture démarre uniquement sur commande.

- La première ouverture de l’onglet chaque jour recherche de nouveaux modèles.
  **Actualiser** relance cette recherche. Le catalogue reste disponible hors ligne.
- Les modèles ONNX compatibles MG-Voca, Piper avec eSpeak et MMS avec vocabulaire
  direct sont pris en charge. Les modèles communautaires sont vérifiés à
  l’installation. Consultez leur provenance et leur licence avant utilisation.
  Les voix MMS proposées sont réservées à un usage non commercial.
- Les voix téléchargées fonctionnent localement. Le moteur ONNX est partagé et
  reste installé après la suppression d’une voix. Piper utilise le port
  [eSpeak NG d’Echogarden](https://github.com/echogarden-project/espeak-ng-emscripten)
  sous GPL-3.0. Le catalogue Piper initial provient de celui d’Actucast,
  établi à partir de [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices).

### Lecture continue

**Alt + V** lit la diapo projetée ou arrête la lecture en cours. **Alt + Maj + V**
lit à partir de la diapo affichée jusqu’à la fin du chapitre ou du contenu.
Dans le menu à côté de **Lire**, choisissez aussi le chapitre entier, la suite du
livre ou le livre entier. La lecture du livre nécessite la traduction biblique
installée sur le poste. Les diapos défilent avec la voix. Un changement manuel
de diapo interrompt la lecture.

## Télécommande hors connexion

1. Dans **Bibliothèque → Télécommande**, cliquez sur **Créer le Wi-Fi et activer la télécommande**. Le PC peut quitter son réseau actuel.
2. Sur le téléphone, rejoignez le réseau MyProjector avec le mot de passe affiché. Acceptez de rester connecté même sans Internet.
3. Ouvrez l’adresse HTTP indiquée dans le navigateur, puis saisissez le code de session (deux mots bibliques et trois chiffres) de la télécommande. Si plusieurs adresses apparaissent, choisissez celle du réseau Wi-Fi créé. Le pare-feu doit permettre au téléphone de joindre le port TCP 11224 sur ce réseau.
4. Après la présentation, désactivez la télécommande et arrêtez le réseau temporaire. Ces deux commandes sont indépendantes.

Linux utilise NetworkManager, nmcli, dnsmasq et une carte compatible avec le mode
point d’accès. Le mode partagé peut également fournir Internet si le poste dispose
d’une connexion. Windows utilise Wi-Fi Direct en mode point d’accès pour les
téléphones classiques, selon la prise en charge par le pilote. Si la carte ne
convient pas, créez le point d’accès sur le téléphone puis connectez-y le PC.

Le serveur HTTP de télécommande écoute sur toutes les interfaces. Utilisez un
réseau de confiance. Le code d’accès et le mot de passe Wi-Fi sont distincts.
