# Antisèches

Une antisèche est une fiche courte (un titre, un texte simple) que les militants lisent devant une porte. TOCTOC ne livre que le mécanisme : le contenu se saisit dans l'écran « Antisèches » ou se charge depuis un fichier tenu hors du dépôt.

## Sélection des fiches

Les fiches se choisissent logement par logement. Dans un immeuble, chaque logement connu reçoit les fiches de ses propres inscrits. Les inscrits qu'aucun logement ne situe, et les maisons, suivent la même règle à l'échelle de l'adresse. Les électeurs des listes complémentaires UE ne comptent jamais.

Un logement reçoit d'abord les fiches de sa situation électorale, puis celles des tranches d'âge de ses inscrits :

| Cible | Fiches affichées quand |
|---|---|
| `sans_inscrit` | le logement ou l'adresse n'a aucun inscrit ciblé, ou le dernier contact y a rencontré un foyer non inscrit |
| `abstention_forte` | un inscrit du logement n'a voté à aucun des deux tours de 2026 |
| `nouvel_inscrit` | un inscrit du logement ne figurait pas sur la liste de 2026 |
| `18-25`, `26-40`, `41-60`, `61+` | un inscrit du logement est dans la tranche d'âge |
| `generale` | à défaut de fiche d'âge : aucun inscrit ciblé, ou aucun âge connu |

## Confidentialité

Une fiche de situation affichée sur un logement laisse deviner si ce foyer vote ou non. Le lien terrain et la feuille imprimée n'en montrent que le titre et le texte, sous un libellé qui nomme le sujet (« Inscription », « Mobilisation », « Nouvel inscrit »), jamais le nom d'une personne ni le motif du choix. Le groupe qui installe TOCTOC décide en connaissance de cause de remplir ou non les cibles de situation : une cible sans fiche n'affiche rien.

## Chargement depuis un fichier

```bash
bin/toctoc import-cheatsheets /chemin/hors/depot/antiseches.md --dry-run
```

```bash
bin/toctoc import-cheatsheets /chemin/hors/depot/antiseches.md
```

La commande remplace toutes les fiches de la base par celles du fichier, en une transaction : les fiches modifiées à l'écran sont remplacées aussi, le fichier fait référence. Relancer la commande sur le même fichier laisse les mêmes fiches. `--dry-run` vérifie le fichier et affiche le nombre de fiches par cible sans rien écrire. `-` à la place du chemin lit l'entrée standard. Le serveur peut rester en marche.

Sur un serveur installé par `deploy/install-server.sh`, la commande se lance sous le compte du service, comme les autres (`docs/deploiement.md`) :

```bash
ssh -t mon-serveur 'sudo -u toctoc env TOCTOC_CONFIG=/etc/toctoc/config.json TOCTOC_ENV_FILE=/etc/toctoc/toctoc.env /opt/toctoc/bin/toctoc import-cheatsheets - < ~/antiseches.md'
```

### Format du fichier

Texte UTF-8, quatre informations par fiche : la cible, l'ordre, le titre et le corps.

```markdown
# Titre libre

Tout ce qui précède la première cible est ignoré : notes, mode d'emploi.

## sans_inscrit

### Titre de la première fiche
Corps de la fiche, sur une ou plusieurs lignes.

### Titre de la deuxième fiche
Corps.

## 18-25

### Titre
Corps.
```

- `## <cible>` ouvre une cible, parmi celles du tableau plus haut. Chaque cible apparaît au plus une fois ; une cible absente du fichier reste sans fiche.
- `### <titre>` ouvre une fiche (200 caractères au plus). L'ordre d'affichage dans une cible est l'ordre du fichier.
- Le corps est tout le texte jusqu'au titre suivant (20 000 caractères au plus). Il s'affiche tel quel, sans mise en forme.
- Un fichier que la commande ne sait pas lire en entier est refusé avec le numéro de la ligne en cause, et rien n'est écrit : cible inconnue, texte entre une cible et sa première fiche, fiche sans titre ou sans corps, fichier sans fiche.
