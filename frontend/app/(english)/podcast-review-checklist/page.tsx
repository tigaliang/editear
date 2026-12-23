import { GuidePage } from "../../../components/guide-page"
import { publicMetadata } from "../../../lib/public-pages"

export const metadata = publicMetadata("en", "podcast-review-checklist")
export default function Page() {
  return <GuidePage locale="en" page="podcast-review-checklist" />
}
