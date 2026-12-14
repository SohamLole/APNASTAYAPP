import {
  EnquiryInbox,
  type EnquiryInboxParams,
} from "@/frontend/components/leads/enquiry-inbox";
import { requirePortal } from "@/server/authorization/guards";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<EnquiryInboxParams>;
}) {
  await requirePortal("super-admin");
  return <EnquiryInbox workspace="super-admin" query={await searchParams} />;
}
