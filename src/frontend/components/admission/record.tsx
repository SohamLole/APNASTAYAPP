import { loadPoliceRecord } from "@/server/documents/police-record";
import Image from "next/image";
import { registrationDetails } from "@/domain/admission/schema";
import { PdfDownload } from "./pdf-download";
import "@/frontend/styles/admission.css";

export async function AdmissionRecord({ tenancyId }: { tenancyId: string }) {
  const { stay } = await loadPoliceRecord(tenancyId);
  const r = stay.registration;
  if (!r) return <p>The registration form has not been submitted yet.</p>;
  const d = registrationDetails.parse(r.details);
  const src = (id: string) => `/api/admission/documents/${id}`;
  return (
    <section className="admin-panel sa-panel partner-card">
      <h2>Tenant registration form</h2>
      <div className="admission-personal">
        <div>
          <p>
            <strong>{d.fullName}</strong> · {d.phone}
          </p>
          <p>Date of birth: {d.dateOfBirth}</p>
          <p>Permanent address: {d.permanentAddress}</p>
          <p>Previous address: {d.previousAddress}</p>
        </div>
        <Image
          unoptimized
          src={src(r.photoId)}
          width={140}
          height={160}
          alt="Tenant passport photograph"
          style={{ objectFit: "contain" }}
        />
      </div>
      <h3>Company information</h3>
      <p>
        {d.companyName} · {d.designation}
      </p>
      <p>{d.companyAddress}</p>
      <p>
        {d.companyPhone} · {d.companyEmail}
      </p>
      <Image
        unoptimized
        src={src(r.signatureId)}
        width={180}
        height={80}
        alt="Tenant signature"
        style={{ objectFit: "contain" }}
      />
      <p>
        <a href={src(r.aadhaarPhotoId)} target="_blank" rel="noreferrer">
          View Aadhaar scan
        </a>{" "}
        ·{" "}
        <a href={src(r.employmentPhotoId)} target="_blank" rel="noreferrer">
          View company ID / joining evidence
        </a>
      </p>
      <h3>Accepted terms · version {r.acceptedRevision}</h3>
      <p>
        Accepted{" "}
        {r.acceptedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
      </p>
      <div className="admission-terms">{r.acceptedTerms}</div>
      <PdfDownload tenancyId={tenancyId} />
    </section>
  );
}
