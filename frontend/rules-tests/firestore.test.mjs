import { readFileSync } from "node:fs"
import { after, before, test } from "node:test"
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing"
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore"

let env
before(async () => {
  const endpoint = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8081"
  const [host, port] = endpoint.split(":")
  env = await initializeTestEnvironment({
    projectId: "demo-editear",
    firestore: { host, port: Number(port), rules: readFileSync("../firestore.rules", "utf8") },
  })
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, "users/alice"), { id: "alice" })
    await setDoc(doc(db, "users/bob"), { id: "bob" })
    await setDoc(doc(db, "users/deleting"), { id: "deleting", deleting: true })
    await setDoc(doc(db, "users/deleting/comparisons/c1"), { processingStatus: "done" })
    await setDoc(doc(db, "users/alice/comparisons/c1"), {
      processingStatus: "done",
      reviewRevision: 0,
    })
    await setDoc(doc(db, "users/alice/comparisons/deleting"), { deleting: true })
    await setDoc(doc(db, "users/alice/comparisons/c1/reviewItems/secret"), { note: "private" })
    await setDoc(doc(db, "users/alice/episodes/e1/versions/v1/uploadSessions/current"), {
      uri: "secret",
    })
    await setDoc(doc(db, "users/alice/usage/daily"), { reservedMinutes: 10 })
    await setDoc(doc(db, "users/orphan/comparisons/c1"), { processingStatus: "done" })
  })
})
after(async () => {
  await env?.cleanup()
})
const verified = (uid) => env.authenticatedContext(uid, { email_verified: true }).firestore()

test("only verified owner may subscribe to a single comparison", async () => {
  await assertSucceeds(getDoc(doc(verified("alice"), "users/alice/comparisons/c1")))
  await assertFails(getDoc(doc(verified("bob"), "users/alice/comparisons/c1")))
  await assertFails(
    getDoc(doc(env.unauthenticatedContext().firestore(), "users/alice/comparisons/c1")),
  )
  await assertFails(
    getDoc(
      doc(
        env.authenticatedContext("alice", { email_verified: false }).firestore(),
        "users/alice/comparisons/c1",
      ),
    ),
  )
  await assertFails(getDocs(collection(verified("alice"), "users/alice/comparisons")))
  await assertFails(getDoc(doc(verified("orphan"), "users/orphan/comparisons/c1")))
  await assertFails(getDoc(doc(verified("deleting"), "users/deleting/comparisons/c1")))
  await assertFails(getDoc(doc(verified("alice"), "users/alice/comparisons/deleting")))
})

test("owner cannot mutate any analysis or privilege fields", async () => {
  const db = verified("alice")
  await assertFails(setDoc(doc(db, "users/alice/comparisons/new"), { processingStatus: "done" }))
  await assertFails(
    updateDoc(doc(db, "users/alice/comparisons/c1"), { reviewRevision: 100, isAdmin: true }),
  )
  await assertFails(deleteDoc(doc(db, "users/alice/comparisons/c1")))
  await assertFails(
    setDoc(doc(db, "users/alice/comparisons/c1/reviewItems/new"), { note: "injected" }),
  )
  await assertFails(updateDoc(doc(db, "users/alice"), { isAdmin: true }))
  await assertFails(updateDoc(doc(db, "users/alice/usage/daily"), { reservedMinutes: -100 }))
})

test("internal records and upload-session credentials stay server-only", async () => {
  const db = verified("alice")
  await assertFails(getDoc(doc(db, "users/alice")))
  await assertFails(getDoc(doc(db, "users/alice/comparisons/c1/reviewItems/secret")))
  await assertFails(getDoc(doc(db, "users/alice/episodes/e1/versions/v1/uploadSessions/current")))
  await assertFails(getDoc(doc(db, "users/alice/usage/daily")))
})

test("the desktop waitlist is accessible only through the server", async () => {
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "desktopWaitlist/entry"), {
      email: "test@example.invalid",
    })
  })
  for (const db of [verified("alice"), env.unauthenticatedContext().firestore()]) {
    await assertFails(getDoc(doc(db, "desktopWaitlist/entry")))
    await assertFails(getDocs(collection(db, "desktopWaitlist")))
    await assertFails(setDoc(doc(db, "desktopWaitlist/new"), { email: "other@example.invalid" }))
    await assertFails(updateDoc(doc(db, "desktopWaitlist/entry"), { launchOfferEligible: true }))
    await assertFails(deleteDoc(doc(db, "desktopWaitlist/entry")))
  }
})
