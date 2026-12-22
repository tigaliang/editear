import { MarketingHome } from "../components/marketing-home"
import { publicMetadata } from "../lib/public-pages"

export const metadata = publicMetadata("en", "home")
export default function Home() {
  return <MarketingHome locale="en" />
}
