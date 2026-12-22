import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name)
    return entry.isDirectory() ? filesIn(file) : [file]
  })
}

const publicRoot = resolve("public")
const buildRoot = resolve(".next")
const assets = filesIn(publicRoot)
const manifests = filesIn(join(buildRoot, "server")).filter((file) => file.endsWith(".nft.json"))
const traced = new Set(
  manifests.flatMap((manifest) => {
    const { files } = JSON.parse(readFileSync(manifest, "utf8"))
    return files.map((file) => resolve(dirname(manifest), file))
  }),
)
const missing = assets.filter((file) => !traced.has(file))
const standalone = join(buildRoot, "standalone")
if (existsSync(standalone)) {
  for (const file of assets) {
    const packaged = join(standalone, "public", relative(publicRoot, file))
    if (!existsSync(packaged) && !missing.includes(file)) missing.push(file)
  }
}
if (missing.length) {
  throw new Error(`Public assets missing from Next.js production output:\n${missing.join("\n")}`)
}
console.log(`Verified ${assets.length} public assets in Next.js production output.`)
