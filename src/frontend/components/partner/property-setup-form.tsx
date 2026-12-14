"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { uploadPropertyPhoto } from "./property-photo-upload";

type UnitDraft = {
  key: string;
  floorName: string;
  floorNumber: number;
  unitName: string;
  kind: "ROOM" | "FLAT";
  monthlyRent: string;
  dailyRent: string;
  deposit: string;
  maintenance: string;
  bedCount: number;
  selectedBeds: number[];
};

type AmenityOption = { id: string; name: string; category: string };
type MediaCategory =
  | "EXTERIOR"
  | "ROOM"
  | "COMMON_AREA"
  | "KITCHEN"
  | "BATHROOM"
  | "AMENITY"
  | "OTHER";
type PhotoDraft = {
  key: string;
  file: File;
  altText: string;
  category: MediaCategory;
  isCover: boolean;
};

function newUnit(index: number): UnitDraft {
  return {
    key: crypto.randomUUID(),
    floorName: "Ground floor",
    floorNumber: 0,
    unitName: `Room ${String(index + 1).padStart(2, "0")}`,
    kind: "ROOM",
    monthlyRent: "10000",
    dailyRent: "500",
    deposit: "10000",
    maintenance: "0",
    bedCount: 3,
    selectedBeds: [1, 2, 3],
  };
}

function floorName(number: number) {
  if (number === 0) return "Ground floor";
  if (number < 0) return `Basement ${Math.abs(number)}`;
  return `Floor ${number}`;
}

function copyUnitToFloor(unit: UnitDraft, targetFloor: number): UnitDraft {
  return {
    ...unit,
    key: crypto.randomUUID(),
    floorName: floorName(targetFloor),
    floorNumber: targetFloor,
    selectedBeds: [...unit.selectedBeds],
  };
}

export function PropertySetupForm({
  mode = "PARTNER",
  listingOnly = false,
  amenities = [],
}: {
  mode?: "PARTNER" | "APNASTAY";
  listingOnly?: boolean;
  amenities?: AmenityOption[];
}) {
  const isSuperAdmin = mode === "APNASTAY";
  const [units, setUnits] = useState<UnitDraft[]>(() => [newUnit(0)]);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [repeatLayout, setRepeatLayout] = useState(false);
  const [sourceFloor, setSourceFloor] = useState(0);
  const [firstCopiedFloor, setFirstCopiedFloor] = useState(1);
  const [floorCopies, setFloorCopies] = useState(1);
  const [layoutMessage, setLayoutMessage] = useState("");
  const [createdPropertyUrl, setCreatedPropertyUrl] = useState<string | null>(
    null,
  );
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  const floorNumbers = [...new Set(units.map((unit) => unit.floorNumber))].sort(
    (a, b) => a - b,
  );
  const selectedSourceFloor = floorNumbers.includes(sourceFloor)
    ? sourceFloor
    : (floorNumbers[0] ?? 0);

  function updateUnit(key: string, patch: Partial<UnitDraft>) {
    setUnits((current) =>
      current.map((unit) => (unit.key === key ? { ...unit, ...patch } : unit)),
    );
  }

  function setBedCount(key: string, value: number) {
    const bedCount = Math.max(1, Math.min(100, value || 1));
    setUnits((current) =>
      current.map((unit) =>
        unit.key === key
          ? {
              ...unit,
              bedCount,
              selectedBeds: unit.selectedBeds.filter((bed) => bed <= bedCount),
            }
          : unit,
      ),
    );
  }

  function toggleBed(key: string, bed: number) {
    setUnits((current) =>
      current.map((unit) => {
        if (unit.key !== key) return unit;
        const selectedBeds = unit.selectedBeds.includes(bed)
          ? unit.selectedBeds.filter((value) => value !== bed)
          : [...unit.selectedBeds, bed].sort((a, b) => a - b);
        return { ...unit, selectedBeds };
      }),
    );
  }

  function duplicateUnit(unit: UnitDraft) {
    setUnits((current) => {
      if (current.length >= 500) return current;
      const names = new Set(
        current
          .filter((item) => item.floorNumber === unit.floorNumber)
          .map((item) => item.unitName),
      );
      let copyNumber = 2;
      let suffix = " copy";
      let unitName = `${unit.unitName.slice(0, 80 - suffix.length)}${suffix}`;
      while (names.has(unitName)) {
        suffix = ` copy ${copyNumber++}`;
        unitName = `${unit.unitName.slice(0, 80 - suffix.length)}${suffix}`;
      }
      return [
        ...current,
        {
          ...unit,
          key: crypto.randomUUID(),
          unitName,
          selectedBeds: [...unit.selectedBeds],
        },
      ];
    });
  }

  function copyFloorLayout() {
    setLayoutMessage("");
    const sourceUnits = units.filter(
      (unit) => unit.floorNumber === selectedSourceFloor,
    );
    if (!Number.isInteger(floorCopies) || floorCopies < 1 || floorCopies > 50) {
      setLayoutMessage("Choose between 1 and 50 similar floors.");
      return;
    }
    if (!Number.isInteger(firstCopiedFloor)) {
      setLayoutMessage("Enter a whole number for the first new floor.");
      return;
    }
    const count = floorCopies;
    const targets = Array.from(
      { length: count },
      (_, index) => firstCopiedFloor + index,
    );
    const existingFloors = new Set(units.map((unit) => unit.floorNumber));
    if (targets.some((floor) => floor < -10 || floor > 200)) {
      setLayoutMessage("Copied floor numbers must be between -10 and 200.");
      return;
    }
    const conflict = targets.find((floor) => existingFloors.has(floor));
    if (!sourceUnits.length) {
      setLayoutMessage("Choose a floor that already has rooms or flats.");
      return;
    }
    if (conflict !== undefined) {
      setLayoutMessage(
        `Floor ${conflict} already exists. Choose the first empty floor number.`,
      );
      return;
    }
    if (units.length + sourceUnits.length * targets.length > 500) {
      setLayoutMessage("This copy would exceed the 500 room or flat limit.");
      return;
    }
    setUnits((current) => [
      ...current,
      ...targets.flatMap((target) =>
        sourceUnits.map((unit) => copyUnitToFloor(unit, target)),
      ),
    ]);
    setLayoutMessage(
      `Copied ${sourceUnits.length} ${sourceUnits.length === 1 ? "unit" : "units"} to ${targets.length} ${targets.length === 1 ? "floor" : "floors"}.`,
    );
    setFirstCopiedFloor(firstCopiedFloor + count);
  }

  function selectPhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    if (selected.length > 12) {
      setMessage("Choose no more than 12 property photos at a time.");
      return;
    }
    const invalid = selected.find(
      (file) =>
        !["image/jpeg", "image/png"].includes(file.type) ||
        file.size > 10 * 1024 * 1024,
    );
    if (invalid) {
      setMessage("Each photo must be a JPEG or PNG no larger than 10 MB.");
      return;
    }
    setMessage("");
    setPhotos(
      selected.map((file, index) => ({
        key: crypto.randomUUID(),
        file,
        altText: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
        category: index === 0 ? "EXTERIOR" : "ROOM",
        isCover: index === 0,
      })),
    );
  }

  function updatePhoto(key: string, patch: Partial<PhotoDraft>) {
    setPhotos((current) =>
      current.map((photo) => {
        if (patch.isCover)
          return photo.key === key
            ? { ...photo, ...patch, isCover: true }
            : { ...photo, isCover: false };
        return photo.key === key ? { ...photo, ...patch } : photo;
      }),
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    if (units.some((unit) => unit.selectedBeds.length === 0)) {
      setMessage("Every room or flat needs at least one selected bed.");
      setPending(false);
      return;
    }
    if (photos.some((photo) => photo.altText.trim().length < 2)) {
      setMessage("Describe every selected property photo.");
      setPending(false);
      return;
    }
    const nullable = (name: string) =>
      String(form.get(name) ?? "").trim() || null;
    try {
      const layout = {
        buildingName: form.get("buildingName"),
        buildingCode: form.get("buildingCode"),
        units: units.map((unit) => ({
          floorName: unit.floorName,
          floorNumber: unit.floorNumber,
          unitName: unit.unitName,
          kind: unit.kind,
          monthlyRent: unit.monthlyRent,
          dailyRent: unit.dailyRent,
          deposit: unit.deposit,
          maintenance: unit.maintenance,
          bedCodes: unit.selectedBeds.map(
            (bed) =>
              `${unit.unitName.replace(/\s+/g, "-").toUpperCase()}-B${bed}`,
          ),
        })),
      };
      const payload = isSuperAdmin
        ? {
            name: form.get("name"),
            code: form.get("code"),
            addressLine1: nullable("addressLine1"),
            addressLine2: nullable("addressLine2"),
            locality: nullable("locality"),
            city: nullable("city"),
            state: nullable("state"),
            postalCode: nullable("postalCode"),
            locationUrl: nullable("locationUrl"),
            timeZone: form.get("timeZone"),
            proration: form.get("proration"),
            dueDay: Number(form.get("dueDay")),
            amenityIds: form.getAll("amenityIds").map(String),
            ...layout,
          }
        : {
            name: form.get("name"),
            addressLine1: nullable("addressLine1"),
            addressLine2: nullable("addressLine2"),
            locality: nullable("locality"),
            city: nullable("city"),
            state: nullable("state"),
            postalCode: nullable("postalCode"),
            locationUrl: nullable("locationUrl"),
            showFullAddressPublicly:
              form.get("showFullAddressPublicly") === "on",
            subscriptionTenantLimit: listingOnly
              ? undefined
              : Number(form.get("subscriptionTenantLimit")),
            status: "ACTIVE",
            amenityIds: form.getAll("amenityIds").map(String),
            ...layout,
          };
      const response = await fetch(
        isSuperAdmin
          ? "/api/super-admin/properties"
          : "/api/partner/properties",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setMessage(result.error ?? "Check the property layout and try again.");
        return;
      }
      const destination = isSuperAdmin
        ? `/super-admin/properties/${result.id}`
        : `/partner/properties/${result.id}`;
      setCreatedPropertyUrl(destination);
      let failedUploads = 0;
      let firstUploadError = "";
      for (const [index, photo] of photos.entries()) {
        setMessage(
          `Property created. Uploading photo ${index + 1} of ${photos.length}…`,
        );
        try {
          await uploadPropertyPhoto(
            isSuperAdmin
              ? `/api/super-admin/properties/${result.id}/media`
              : `/api/partner/properties/${result.id}/media`,
            photo.file,
            {
              altText: photo.altText.trim(),
              category: photo.category,
              isCover: photo.isCover,
            },
          );
        } catch (error) {
          failedUploads += 1;
          firstUploadError ||=
            error instanceof Error ? error.message : "Upload failed.";
        }
      }
      if (failedUploads) {
        setMessage(
          `Property created, but ${failedUploads} ${failedUploads === 1 ? "photo" : "photos"} could not be uploaded. ${firstUploadError} Open the property to retry.`,
        );
        return;
      }
      router.push(destination);
      router.refresh();
    } catch {
      setMessage("Connection interrupted. Refresh before trying again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="partner-setup" onSubmit={submit}>
      <section className="partner-card">
        <div className="partner-heading">
          <div>
            <p className="eyebrow">01 · Property</p>
            <h2>
              {isSuperAdmin
                ? "Property and finance configuration"
                : listingOnly
                  ? "Property details"
                  : "Property and subscription capacity"}
            </h2>
          </div>
          <span className="partner-owner-lock">Owner controlled</span>
        </div>
        <div className="partner-setup-fields">
          <label>
            PG property name *
            <input name="name" required minLength={2} maxLength={160} />
          </label>
          {isSuperAdmin && (
            <label>
              APNASTAY property code *
              <input
                name="code"
                required
                pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){2,39}"
                title="Use 3–40 letters, numbers, hyphens or underscores, starting with a letter or number."
              />
              <small>Use 3–40 letters, numbers, hyphens or underscores.</small>
            </label>
          )}
          <label>
            Building name *
            <input name="buildingName" required defaultValue="Main building" />
          </label>
          <label>
            Building code *
            <input
              name="buildingCode"
              required
              defaultValue="MAIN"
              pattern="[A-Za-z0-9](?:[A-Za-z0-9_]|-){0,39}"
              title="Use 1–40 letters, numbers, hyphens or underscores, starting with a letter or number."
            />
          </label>
          {!isSuperAdmin && !listingOnly && (
            <label>
              Licensed tenant capacity *
              <input
                name="subscriptionTenantLimit"
                type="number"
                min={1}
                max={10000}
                defaultValue={50}
                required
              />
              <small>
                A 50-tenant PG is billed differently from a 100-tenant PG.
              </small>
            </label>
          )}
          <label>
            Street address
            <input name="addressLine1" maxLength={240} />
          </label>
          <label>
            Address line 2
            <input name="addressLine2" maxLength={240} />
          </label>
          <label>
            Locality
            <input name="locality" maxLength={120} />
          </label>
          <label>
            City
            <input name="city" maxLength={120} />
          </label>
          <label>
            State
            <input name="state" maxLength={120} />
          </label>
          <label>
            Postal code
            <input name="postalCode" maxLength={20} />
          </label>
          <label>
            Google Maps or location link
            <input
              name="locationUrl"
              type="url"
              inputMode="url"
              placeholder="https://maps.app.goo.gl/..."
              maxLength={2048}
            />
            <small>Paste a share link for directions to the property.</small>
          </label>
          {isSuperAdmin ? (
            <>
              <label>
                Operational timezone
                <input name="timeZone" defaultValue="Asia/Kolkata" required />
              </label>
              <label>
                Rent proration
                <select name="proration" defaultValue="FULL_MONTH">
                  <option value="FULL_MONTH">Full month</option>
                  <option value="DAILY_PRORATION">Daily proration</option>
                </select>
              </label>
              <label>
                Rent due day
                <input
                  name="dueDay"
                  type="number"
                  min={1}
                  max={28}
                  defaultValue={5}
                  required
                />
              </label>
            </>
          ) : (
            <label className="partner-inline-check">
              <input type="checkbox" name="showFullAddressPublicly" />
              Show the full address publicly
            </label>
          )}
        </div>
      </section>

      <section className="partner-card">
        <div className="partner-heading">
          <div>
            <p className="eyebrow">02 · Amenities</p>
            <h2>What does this property offer?</h2>
            <p>Select everything available now. You can change this later.</p>
          </div>
          <span className="partner-owner-lock">Optional</span>
        </div>
        {amenities.length ? (
          <div className="partner-check-grid partner-amenity-picker">
            {amenities.map((amenity) => (
              <label key={amenity.id}>
                <input type="checkbox" name="amenityIds" value={amenity.id} />
                <span>
                  <strong>{amenity.name}</strong>
                  <small>{amenity.category}</small>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="partner-alert">
            No amenity options are configured yet. The property can still be
            created.
          </p>
        )}
      </section>

      <section className="partner-card">
        <div className="partner-heading">
          <div>
            <p className="eyebrow">03 · Layout</p>
            <h2>Room, flat and bed plan</h2>
            <p>
              Select the beds that physically exist. Property Admins can assign
              residents, but only the owner can change this layout and pricing.
            </p>
          </div>
          <button
            className="button button-secondary"
            type="button"
            onClick={() =>
              setUnits((current) => [...current, newUnit(current.length)])
            }
          >
            Add room or flat
          </button>
        </div>
        <fieldset className="partner-repeat-layout">
          <legend>Are the rooms and layout the same on multiple floors?</legend>
          <div className="partner-choice-row">
            <label>
              <input
                type="radio"
                name="repeatLayout"
                checked={!repeatLayout}
                onChange={() => setRepeatLayout(false)}
              />
              No, I will add each floor separately
            </label>
            <label>
              <input
                type="radio"
                name="repeatLayout"
                checked={repeatLayout}
                onChange={() => setRepeatLayout(true)}
              />
              Yes, copy an existing floor layout
            </label>
          </div>
          {repeatLayout && (
            <div className="partner-copy-controls">
              <label>
                Copy layout from
                <select
                  value={selectedSourceFloor}
                  onChange={(event) =>
                    setSourceFloor(Number(event.target.value))
                  }
                >
                  {floorNumbers.map((number) => (
                    <option value={number} key={number}>
                      {floorName(number)} ({number})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                First new floor number
                <input
                  type="number"
                  min={-10}
                  max={200}
                  value={firstCopiedFloor}
                  onChange={(event) =>
                    setFirstCopiedFloor(Number(event.target.value))
                  }
                />
              </label>
              <label>
                Number of similar floors
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={floorCopies}
                  onChange={(event) =>
                    setFloorCopies(Number(event.target.value))
                  }
                />
              </label>
              <button
                className="button button-secondary"
                type="button"
                onClick={copyFloorLayout}
              >
                Create similar floors
              </button>
            </div>
          )}
          {layoutMessage && <p role="status">{layoutMessage}</p>}
        </fieldset>
        <div className="partner-layout-list">
          {units.map((unit, unitIndex) => (
            <article className="partner-layout-unit" key={unit.key}>
              <div className="partner-layout-unit-heading">
                <strong>{unit.unitName || `Unit ${unitIndex + 1}`}</strong>
                <div className="partner-layout-actions">
                  <button
                    type="button"
                    onClick={() => duplicateUnit(unit)}
                    disabled={units.length >= 500}
                  >
                    Copy room
                  </button>
                  {units.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setUnits((current) =>
                          current.filter((item) => item.key !== unit.key),
                        )
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              <div className="partner-setup-fields compact">
                <label>
                  Floor name
                  <input
                    value={unit.floorName}
                    onChange={(event) =>
                      updateUnit(unit.key, { floorName: event.target.value })
                    }
                    required
                  />
                </label>
                <label>
                  Floor number
                  <input
                    type="number"
                    min={-10}
                    max={200}
                    value={unit.floorNumber}
                    onChange={(event) =>
                      updateUnit(unit.key, {
                        floorNumber: Number(event.target.value),
                      })
                    }
                    required
                  />
                </label>
                <label>
                  Room / flat name
                  <input
                    value={unit.unitName}
                    onChange={(event) =>
                      updateUnit(unit.key, { unitName: event.target.value })
                    }
                    required
                  />
                </label>
                <label>
                  Type
                  <select
                    value={unit.kind}
                    onChange={(event) =>
                      updateUnit(unit.key, {
                        kind: event.target.value as "ROOM" | "FLAT",
                      })
                    }
                  >
                    <option value="ROOM">Room</option>
                    <option value="FLAT">Flat</option>
                  </select>
                </label>
                <label>
                  Monthly rent (₹)
                  <input
                    value={unit.monthlyRent}
                    onChange={(event) =>
                      updateUnit(unit.key, { monthlyRent: event.target.value })
                    }
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                    required
                  />
                </label>
                <label>
                  Daily rent (₹)
                  <input
                    value={unit.dailyRent}
                    onChange={(event) =>
                      updateUnit(unit.key, { dailyRent: event.target.value })
                    }
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                    required
                  />
                </label>
                <label>
                  Deposit (₹)
                  <input
                    value={unit.deposit}
                    onChange={(event) =>
                      updateUnit(unit.key, { deposit: event.target.value })
                    }
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                    required
                  />
                </label>
                <label>
                  Monthly maintenance (₹)
                  <input
                    value={unit.maintenance}
                    onChange={(event) =>
                      updateUnit(unit.key, { maintenance: event.target.value })
                    }
                    inputMode="decimal"
                    pattern="[0-9]+(\.[0-9]{1,2})?"
                    required
                  />
                </label>
                <label>
                  Bed positions
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={unit.bedCount}
                    onChange={(event) =>
                      setBedCount(unit.key, Number(event.target.value))
                    }
                  />
                </label>
              </div>
              <fieldset className="partner-bed-planner">
                <legend>
                  Select usable beds · {unit.selectedBeds.length} selected
                </legend>
                <div className="partner-bed-grid">
                  {Array.from(
                    { length: unit.bedCount },
                    (_, index) => index + 1,
                  ).map((bed) => (
                    <label key={bed}>
                      <input
                        type="checkbox"
                        checked={unit.selectedBeds.includes(bed)}
                        onChange={() => toggleBed(unit.key, bed)}
                      />
                      <span>
                        <i aria-hidden="true" />B{bed}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </article>
          ))}
        </div>
      </section>

      <section className="partner-card">
        <div className="partner-heading">
          <div>
            <p className="eyebrow">04 · Photos</p>
            <h2>Add property photos</h2>
            <p>
              Choose up to 12 JPEG or PNG images. The cover photo appears first.
            </p>
          </div>
          <span className="partner-owner-lock">Optional</span>
        </div>
        <label className="partner-photo-picker">
          Property photos
          <input
            type="file"
            accept="image/jpeg,image/png"
            multiple
            onChange={(event) => selectPhotos(event.target.files)}
          />
          <small>Maximum 10 MB per image.</small>
        </label>
        {photos.length > 0 && (
          <div className="partner-photo-list">
            {photos.map((photo) => (
              <article key={photo.key}>
                <div className="partner-photo-name">
                  <strong>{photo.file.name}</strong>
                  <small>{(photo.file.size / 1024 / 1024).toFixed(1)} MB</small>
                </div>
                <label>
                  Photo description
                  <input
                    value={photo.altText}
                    maxLength={320}
                    required
                    onChange={(event) =>
                      updatePhoto(photo.key, { altText: event.target.value })
                    }
                  />
                </label>
                <label>
                  Category
                  <select
                    value={photo.category}
                    onChange={(event) =>
                      updatePhoto(photo.key, {
                        category: event.target.value as MediaCategory,
                      })
                    }
                  >
                    <option value="EXTERIOR">Exterior</option>
                    <option value="ROOM">Room</option>
                    <option value="COMMON_AREA">Common area</option>
                    <option value="KITCHEN">Kitchen</option>
                    <option value="BATHROOM">Bathroom</option>
                    <option value="AMENITY">Amenity</option>
                    <option value="OTHER">Other</option>
                  </select>
                </label>
                <label className="partner-inline-check">
                  <input
                    type="radio"
                    name="coverPhoto"
                    checked={photo.isCover}
                    onChange={() => updatePhoto(photo.key, { isCover: true })}
                  />
                  Use as cover
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setPhotos((current) => {
                      const remaining = current.filter(
                        (item) => item.key !== photo.key,
                      );
                      if (photo.isCover && remaining.length)
                        remaining[0] = { ...remaining[0], isCover: true };
                      return remaining;
                    })
                  }
                >
                  Remove
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="partner-setup-submit">
        <div>
          <strong>
            Create property with {isSuperAdmin ? "fixed" : "locked owner"}{" "}
            layout
          </strong>
          <p>
            {isSuperAdmin
              ? "The PG and its room availability will be published automatically."
              : "The PG will be published automatically when your subscription is active and your plan has room for another listing."}
          </p>
        </div>
        <button
          className="button"
          type="submit"
          disabled={pending || Boolean(createdPropertyUrl)}
        >
          {pending ? "Creating property…" : "Create property & layout"}
        </button>
      </div>
      <p className="form-error" role="alert">
        {message}
      </p>
      {createdPropertyUrl && (
        <button
          className="button"
          type="button"
          onClick={() => router.push(createdPropertyUrl)}
        >
          Open created property
        </button>
      )}
    </form>
  );
}

export function AddPropertyUnitForm({
  propertyId,
  buildings,
}: {
  propertyId: string;
  buildings: { id: string; name: string }[];
}) {
  const [bedCount, setBedCount] = useState(3);
  const [selectedBeds, setSelectedBeds] = useState([1, 2, 3]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  function changeBedCount(value: number) {
    const next = Math.max(1, Math.min(100, value || 1));
    setBedCount(next);
    setSelectedBeds((current) => current.filter((bed) => bed <= next));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedBeds.length) {
      setMessage("Select at least one usable bed.");
      return;
    }
    setPending(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const unitName = String(form.get("unitName"));
    try {
      const response = await fetch(`/api/partner/properties/${propertyId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "layout-unit",
          buildingId: form.get("buildingId"),
          floorName: form.get("floorName"),
          floorNumber: Number(form.get("floorNumber")),
          unitName,
          kind: form.get("kind"),
          monthlyRent: form.get("monthlyRent"),
          dailyRent: form.get("dailyRent"),
          deposit: form.get("deposit"),
          maintenance: form.get("maintenance"),
          bedCodes: selectedBeds.map(
            (bed) => `${unitName.replace(/\s+/g, "-").toUpperCase()}-B${bed}`,
          ),
        }),
      });
      const result = await response.json();
      setMessage(
        response.ok
          ? "Room or flat added to the owner-controlled layout."
          : (result.error ?? "Could not update the layout."),
      );
      if (response.ok) router.refresh();
    } catch {
      setMessage("Connection interrupted. Refresh before trying again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="partner-stack" onSubmit={submit}>
      <div className="partner-setup-fields compact">
        <label>
          Building
          <select name="buildingId" required>
            {buildings.map((building) => (
              <option key={building.id} value={building.id}>
                {building.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Floor name
          <input name="floorName" defaultValue="Ground floor" required />
        </label>
        <label>
          Floor number
          <input
            name="floorNumber"
            type="number"
            min={-10}
            max={200}
            defaultValue={0}
            required
          />
        </label>
        <label>
          Room / flat name
          <input name="unitName" required />
        </label>
        <label>
          Type
          <select name="kind" defaultValue="ROOM">
            <option value="ROOM">Room</option>
            <option value="FLAT">Flat</option>
          </select>
        </label>
        <label>
          Monthly rent (₹)
          <input name="monthlyRent" defaultValue="10000" required />
        </label>
        <label>
          Daily rent (₹)
          <input name="dailyRent" defaultValue="500" required />
        </label>
        <label>
          Deposit (₹)
          <input name="deposit" defaultValue="10000" required />
        </label>
        <label>
          Monthly maintenance (₹)
          <input name="maintenance" defaultValue="0" required />
        </label>
        <label>
          Bed positions
          <input
            type="number"
            min={1}
            max={100}
            value={bedCount}
            onChange={(event) => changeBedCount(Number(event.target.value))}
          />
        </label>
      </div>
      <fieldset className="partner-bed-planner">
        <legend>Select usable beds · {selectedBeds.length} selected</legend>
        <div className="partner-bed-grid">
          {Array.from({ length: bedCount }, (_, index) => index + 1).map(
            (bed) => (
              <label key={bed}>
                <input
                  type="checkbox"
                  checked={selectedBeds.includes(bed)}
                  onChange={() =>
                    setSelectedBeds((current) =>
                      current.includes(bed)
                        ? current.filter((value) => value !== bed)
                        : [...current, bed].sort((a, b) => a - b),
                    )
                  }
                />
                <span>
                  <i aria-hidden="true" />B{bed}
                </span>
              </label>
            ),
          )}
        </div>
      </fieldset>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "Updating layout…" : "Add to property layout"}
      </button>
      <p role="status">{message}</p>
    </form>
  );
}
