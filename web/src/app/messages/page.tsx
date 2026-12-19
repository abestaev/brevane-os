import { getMessages, decisions, CATS } from "@/lib/messages";
import Messages from "./Messages";

export const dynamic = "force-dynamic";

export default async function Page() {
  const d = await getMessages();
  return <Messages d={d} dec={decisions(d)} cats={CATS} />;
}
