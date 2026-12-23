import { LegalPage } from "../../../components/legal-page"
import { publicMetadata } from "../../../lib/public-pages"

export const metadata = publicMetadata("en", "support")
export default function Page() {
  return <LegalPage locale="en" page="support" />
}
