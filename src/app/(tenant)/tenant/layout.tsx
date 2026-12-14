import { Suspense } from "react";
import { TenantNavigation } from "@/frontend/components/layout/tenant-navigation";
import { NoticeTicker } from "@/frontend/components/tenant/notice-ticker";
import { requirePortal } from "@/server/authorization/guards";
import { getMyNoticeHighlights } from "@/server/repositories/workflows";
import "@/frontend/styles/tenant.css";
export const metadata = {
  title: "YOUR STAY",
  robots: { index: false, follow: false },
};

async function TenantNoticeStrip() {
  const highlights = await getMyNoticeHighlights();
  return (
    <NoticeTicker
      notices={highlights.map(({ noticeId, notice }) => ({
        id: noticeId,
        title: notice.title,
      }))}
    />
  );
}
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePortal("tenant");
  return (
    <div className="portal portal-tenant">
      <TenantNavigation />
      <main id="main-content" className="portal-main">
        <Suspense fallback={null}>
          <TenantNoticeStrip />
        </Suspense>
        {children}
      </main>
    </div>
  );
}
