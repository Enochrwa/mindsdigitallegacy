/** Compares document and index counts of two databases after a restore. Usage: node ops/compare.mjs a b */
import mongoose from "mongoose";

const [source, target] = process.argv.slice(2);
const uri = process.env.RESTORE_URI;
if (!source || !target || !uri)
  throw new Error("usage: RESTORE_URI=... node ops/compare.mjs source target");

await mongoose.connect(uri);
const client = mongoose.connection.getClient();
const names = (await client.db(source).listCollections().toArray()).map((c) => c.name).sort();
let different = 0;
let documents = 0;
for (const name of names) {
  const [a, b] = [source, target].map((db) => client.db(db).collection(name));
  const [countA, countB] = [await a.countDocuments(), await b.countDocuments()];
  const indexes = [(await a.indexes()).length, countB === 0 ? 0 : (await b.indexes()).length];
  documents += countA;
  if (countA !== countB || (countA > 0 && indexes[0] !== indexes[1])) {
    different += 1;
    console.log(`${name}: documents ${countA}/${countB}, indexes ${indexes[0]}/${indexes[1]}`);
  }
}
console.log(`${names.length} collections, ${documents} documents, ${different} different`);
await mongoose.disconnect();
process.exitCode = different === 0 && names.length > 0 ? 0 : 1;
