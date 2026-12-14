import { notFound } from "next/navigation";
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
  const user = await requirePortal("admin");
  if (user.assignment?.property.ownershipType !== "APNASTAY") notFound();
  return <EnquiryInbox workspace="admin" query={await searchParams} />;
}
