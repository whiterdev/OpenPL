// Imprime las notas de una versión desde src/changelog.ts para el release y latest.json.
// Uso: node --experimental-strip-types scripts/release-notes.ts 1.0.0-beta.20
import { changelog, releaseNotes } from "../src/changelog.ts";

const version = process.argv[2];
const release = changelog.find((entry) => entry.version === version);
if (release) console.log(releaseNotes(release));
