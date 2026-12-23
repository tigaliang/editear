import { GuidePage } from "../../../components/guide-page"
import { publicMetadata } from "../../../lib/public-pages"

export const metadata = publicMetadata("en", "compare-audio-files")
export default function Page() {
  return <GuidePage locale="en" page="compare-audio-files" />
}
