"use client";
import RosterReviewPanel,{ downloadIssues } from "./RosterReviewPanel";
import {reviewRoster,type Review,type Correction} from "./rosterReview";
import { useCampusMartConfirm } from "@/components/common/CampusMartConfirm";


import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  useRouter,
} from "next/navigation";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

const ADMIN_TOKEN_KEY =
  "campusmart-admin-token";

type RosterStatus =
  | "processing"
  | "active"
  | "archived"
  | "failed";

type RosterPreview = {
  valid: boolean;

  headers: string[];

  totalDataRows: number;

  acceptedRecordCount: number;

  rejectedRowCount: number;

  activeRecordCount: number;

  inactiveRecordCount: number;

  fileErrors: {
    code: string;

    message: string;
  }[];

  rejectedRows: {
    sourceRowNumber: number;

    code: string;

    message: string;

    matricNumber?:
      | string
      | null;
  }[];

  rejectedRowsTruncated: boolean;
  overlap?: {
    newMatricNumbers: number;
    alreadyInOtherSources: number;
    conflicts: number;
  };
};

type ActiveRoster = {
  id: string;

  status: RosterStatus;

  academicSession: string;

  sourceIssuer: string;

  sourceReference?:
    | string
    | null;

  originalFileName: string;

  validFrom?:
    | string
    | null;

  expiresAt?:
    | string
    | null;

  recordCount: number;

  activeRecordCount: number;

  inactiveRecordCount: number;

  importedAt: string;

  activatedAt?:
    | string
    | null;
  rosterScope?: string;
  trustedForAutomatedVerification?: boolean;

  importedByAdmin?:
    | {
        id: string;

        name: string;

        role: string;
      }
    | null;
};

type RosterHistoryItem = {
  id: string;

  status: RosterStatus;
  rosterScope?: string;
  sourceUnit?: string | null;
  trustedForAutomatedVerification?: boolean;

  academicSession: string;

  sourceIssuer: string;

  sourceReference?:
    | string
    | null;

  originalFileName: string;

  validFrom?:
    | string
    | null;

  expiresAt?:
    | string
    | null;

  recordCount: number;

  activeRecordCount: number;

  inactiveRecordCount: number;

  rejectedRowCount: number;

  importedAt: string;

  activatedAt?:
    | string
    | null;

  archivedAt?:
    | string
    | null;

  failureReason?:
    | string
    | null;

  importedByAdmin?:
    | {
        id: string;

        name: string;

        email: string;

        role: string;
      }
    | null;
};

type ImportMetadata = {
  academicSession: string;

  sourceIssuer: string;

  sourceReference: string;

  validFrom: string;

  expiresAt: string;
};

const EMPTY_METADATA:
  ImportMetadata = {
    academicSession: "",

    sourceIssuer: "",

    sourceReference: "",

    validFrom: "",

    expiresAt: "",
  };

function formatDate(
  value?:
    | string
    | null
) {
  if (!value) {
    return "Not set";
  }

  const date =
    new Date(
      value
    );

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "Not set";
  }

  return date.toLocaleDateString(
    "en-GB",
    {
      day:
        "numeric",

      month:
        "short",

      year:
        "numeric",
    }
  );
}

function formatDateTime(
  value?:
    | string
    | null
) {
  if (!value) {
    return "Not available";
  }

  const date =
    new Date(
      value
    );

  if (
    Number.isNaN(
      date.getTime()
    )
  ) {
    return "Not available";
  }

  return date.toLocaleString(
    "en-GB",
    {
      day:
        "numeric",

      month:
        "short",

      year:
        "numeric",

      hour:
        "2-digit",

      minute:
        "2-digit",
    }
  );
}

function formatFileSize(
  bytes:
    number
) {
  if (
    bytes <
    1024
  ) {
    return `${bytes} B`;
  }

  if (
    bytes <
    1024 * 1024
  ) {
    return `${(
      bytes /
      1024
    ).toFixed(
      1
    )} KB`;
  }

  return `${(
    bytes /
    1024 /
    1024
  ).toFixed(
    1
  )} MB`;
}

function statusClasses(
  status:
    RosterStatus
) {
  switch (status) {
    case "active":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";

    case "archived":
      return "border-slate-200 bg-slate-100 text-slate-600";

    case "processing":
      return "border-blue-200 bg-blue-50 text-blue-700";

    case "failed":
      return "border-red-200 bg-red-50 text-red-700";

    default:
      return "border-slate-200 bg-slate-100 text-slate-600";
  }
}

function statusLabel(
  status:
    RosterStatus
) {
  switch (status) {
    case "active":
      return "Imported";

    case "archived":
      return "Archived";

    case "processing":
      return "Processing";

    case "failed":
      return "Failed";

    default:
      return status;
  }
}

export default function UniversityRosterPanel({
  universityId,
  onCertificationChanged,
}: {
  universityId: string;
  onCertificationChanged?: () => void;
}) {
  const campusMartConfirm = useCampusMartConfirm();

  const router =
    useRouter();

  const fileInputRef =
    useRef<HTMLInputElement | null>(
      null
    );

  const [
    selectedFile,
    setSelectedFile,
  ] =
    useState<File | null>(
      null
    );

  const [
    preview,
    setPreview,
  ] =
    useState<RosterPreview | null>(
      null
    );

  const [
    metadata,
    setMetadata,
  ] =
    useState<ImportMetadata>(
      EMPTY_METADATA
    );

  const [
    activeRoster,
    setActiveRoster,
  ] =
    useState<ActiveRoster | null>(
      null
    );
  const [sourceAction, setSourceAction] = useState<{id:string; action:"certify"|"archive"}|null>(null);
  const [sourceReason, setSourceReason] = useState("");
  const [sourceScope, setSourceScope] = useState<"institution"|"faculty"|"department">("department");
  const [sourceUnit, setSourceUnit] = useState("");
  const [sourceConfirmed, setSourceConfirmed] = useState(false);
  const [sourceBusy, setSourceBusy] = useState(false);


  const [
    history,
    setHistory,
  ] =
    useState<
      RosterHistoryItem[]
    >([]);

  const [
    loadingData,
    setLoadingData,
  ] =
    useState(
      true
    );

  const [
    previewing,
    setPreviewing,
  ] =
    useState(
      false
    );

  const [
    importing,
    setImporting,
  ] =
    useState(
      false
    );

  const [
    error,
    setError,
  ] =
    useState(
      ""
    );

  const [
    notice,
    setNotice,
  ] =
    useState(
      ""
    );

  const getAdminToken =
    useCallback(
      () => {
        const token =
          sessionStorage.getItem(
            ADMIN_TOKEN_KEY
          );

        if (!token) {
          router.replace(
            "/admin/login"
          );

          return null;
        }

        return token;
      },
      [
        router,
      ]
    );

  const handleUnauthorized =
    useCallback(
      () => {
        sessionStorage.removeItem(
          ADMIN_TOKEN_KEY
        );

        router.replace(
          "/admin/login"
        );
      },
      [
        router,
      ]
    );

  const loadRosterData =
    useCallback(
      async (
        showLoading =
          true
      ) => {
        if (
          !universityId
        ) {
          return;
        }

        const token =
          getAdminToken();

        if (!token) {
          return;
        }

        if (
          showLoading
        ) {
          setLoadingData(
            true
          );
        }

        setError(
          ""
        );

        try {
          const [
            activeResponse,
            historyResponse,
          ] =
            await Promise.all([
              fetch(
                `${API_URL}/api/admin/universities/${universityId}/rosters/active`,
                {
                  headers: {
                    Authorization:
                      `Bearer ${token}`,
                  },

                  cache:
                    "no-store",
                }
              ),

              fetch(
                `${API_URL}/api/admin/universities/${universityId}/rosters`,
                {
                  headers: {
                    Authorization:
                      `Bearer ${token}`,
                  },

                  cache:
                    "no-store",
                }
              ),
            ]);

          if (
            activeResponse.status ===
              401 ||
            historyResponse.status ===
              401
          ) {
            handleUnauthorized();

            return;
          }

          const [
            activeData,
            historyData,
          ] =
            await Promise.all([
              activeResponse
                .json()
                .catch(
                  () =>
                    null
                ),

              historyResponse
                .json()
                .catch(
                  () =>
                    null
                ),
            ]);

          if (
            !activeResponse.ok ||
            !activeData?.success
          ) {
            throw new Error(
              activeData?.message ||
                "Unable to load the active university roster."
            );
          }

          if (
            !historyResponse.ok ||
            !historyData?.success
          ) {
            throw new Error(
              historyData?.message ||
                "Unable to load roster import history."
            );
          }

          setActiveRoster(
            activeData.rosterImport ??
              null
          );

          setHistory(
            Array.isArray(
              historyData.imports
            )
              ? historyData.imports
              : []
          );
        } catch (
          requestError
        ) {
          console.error(
            "Load university roster data failed:",
            requestError
          );

          setError(
            requestError instanceof
              Error
              ? requestError.message
              : "Unable to load university roster information."
          );
        } finally {
          if (
            showLoading
          ) {
            setLoadingData(
              false
            );
          }
        }
      },
      [
        universityId,
        getAdminToken,
        handleUnauthorized,
      ]
    );

  useEffect(() => {
    void loadRosterData();
  }, [
    loadRosterData,
  ]);

  const [review,setReview]=useState<Review|null>(null);
  const [held,setHeld]=useState<Review|null>(null);
  const [prepared,setPrepared]=useState<File|null>(null);
  const [editing,setEditing]=useState(false);
  const corrections=useRef<Record<number,Correction>>({});
  const resetReview=()=>{
    setReview(null);setEditing(false);setPrepared(null);setPreview(null);
    corrections.current={};
  };
  const canImport =
    useMemo(
      () => {
        return Boolean(
          selectedFile &&
            preview?.valid &&
            metadata
              .academicSession
              .trim() &&
            metadata
              .sourceIssuer
              .trim()
        );
      },
      [
        selectedFile,
        preview,
        metadata,
      ]
    );

  const clearSelection =
    () => {
      resetReview();setCurrentStudentsOnly(false);
      setSelectedFile(
        null
      );

      setPreview(
        null
      );

      setError(
        ""
      );

      setNotice(
        ""
      );

      if (
        fileInputRef.current
      ) {
        fileInputRef.current.value =
          "";
      }
    };

  const chooseFile =
    (
      file:
        File | null
    ) => {
      setNotice(
        ""
      );

      setError(
        ""
      );

      setPreview(
        null
      );

      resetReview();setCurrentStudentsOnly(false);
      if (!file) {
        setSelectedFile(
          null
        );

        return;
      }

      if (
        !file.name
          .toLowerCase()
          .endsWith(
            ".csv"
          )
      ) {
        setSelectedFile(
          null
        );

        setError(
          "Choose a CSV file."
        );

        if (
          fileInputRef.current
        ) {
          fileInputRef.current.value =
            "";
        }

        return;
      }

      if (
        file.size >
        10 * 1024 * 1024
      ) {
        setSelectedFile(
          null
        );

        setError(
          "University roster CSV files must be 10 MB or smaller."
        );

        if (
          fileInputRef.current
        ) {
          fileInputRef.current.value =
            "";
        }

        return;
      }

      setSelectedFile(
        file
      );
    };

  const [currentStudentsOnly, setCurrentStudentsOnly] = useState(false);

  const previewRoster =
    async (edits=corrections.current) => {
      if (
        !selectedFile
      ) {
        setError(
          "Choose a roster CSV first."
        );

        return;
      }

      const token =
        getAdminToken();

      if (!token) {
        return;
      }

      setPreviewing(
        true
      );

      setError(
        ""
      );

      setNotice(
        ""
      );

      try {
        setPreview(null);setPrepared(null);
        const next=reviewRoster(await selectedFile.text(),currentStudentsOnly,edits);
        corrections.current=edits;
        setReview(next);
        if(!next.ready)return;
        const clean=new File([next.csv],selectedFile.name,{type:"text/csv"});
        if(clean.size>10*1024*1024)throw Error("Split this roster into smaller files. The prepared CSV exceeds 10 MB.");
        const formData=new FormData();
        formData.append("file",clean);
        formData.append("currentStudentsOnly", currentStudentsOnly ? "true" : "false");

        const response =
          await fetch(
            `${API_URL}/api/admin/universities/${universityId}/rosters/preview`,
            {
              method:
                "POST",

              headers: {
                Authorization:
                  `Bearer ${token}`,
              },

              body:
                formData,
            }
          );

        if (
          response.status ===
          401
        ) {
          handleUnauthorized();

          return;
        }

        const data =
          await response
            .json()
            .catch(
              () =>
                null
            );

        if (
          !response.ok ||
          !data?.success ||
          !data.preview
        ) {
          throw new Error(
            data?.message ||
              "Unable to preview this roster."
          );
        }

        if(!data.preview.valid || data.preview.acceptedRecordCount!==next.ready || data.preview.activeRecordCount!==next.active || data.preview.rejectedRowCount!==0)
          throw Error("The server could not confirm the prepared rows. Check the roster and preview again.");
        setPrepared(clean);
        setPreview(data.preview as RosterPreview);
      } catch (
        requestError
      ) {
        console.error(
          "Preview roster failed:",
          requestError
        );

        setError(
          requestError instanceof
            Error
            ? requestError.message
            : "Unable to preview this roster."
        );
      } finally {
        setPreviewing(
          false
        );
      }
    };

  const importRoster =
    async () => {
      if (
        !selectedFile
      ) {
        setError(
          "Choose a roster CSV first."
        );

        return;
      }

      if (
        !preview?.valid || !prepared || !review || editing || previewing
      ) {
        setError(
          "Preview the roster and resolve all validation errors before importing."
        );

        return;
      }

      const academicSession =
        metadata
          .academicSession
          .trim();

      const sourceIssuer =
        metadata
          .sourceIssuer
          .trim();

      const sourceReference =
        metadata
          .sourceReference
          .trim();

      if (
        !academicSession
      ) {
        setError(
          "Academic session is required."
        );

        return;
      }

      if (
        !sourceIssuer
      ) {
        setError(
          "Roster issuer or source is required."
        );

        return;
      }

      if (
        metadata.validFrom &&
        metadata.expiresAt
      ) {
        const validFrom =
          new Date(
            `${metadata.validFrom}T00:00:00`
          );

        const expiresAt =
          new Date(
            `${metadata.expiresAt}T23:59:59`
          );

        if (
          validFrom.getTime() >
          expiresAt.getTime()
        ) {
          setError(
            "Expiry must be later than the valid-from date."
          );

          return;
        }
      }

      const confirmation = `Import ${review.ready} of ${review.total} rows? ${review.issues.length} held for review will be excluded. Existing sources stay in place. Choose Automatic checks under Verification and save to approve this CSV.`;

      if (
        !await campusMartConfirm({ title: "Confirm action", description: confirmation, danger: false })
      ) {
        return;
      }

      const token =
        getAdminToken();

      if (!token) {
        return;
      }

      setImporting(
        true
      );

      setError(
        ""
      );

      setNotice(
        ""
      );

      try {
        const formData =
          new FormData();

        formData.append(
          "file",
          prepared
        );
        formData.append("currentStudentsOnly", currentStudentsOnly ? "true" : "false");

        formData.append(
          "academicSession",
          academicSession
        );

        formData.append(
          "sourceIssuer",
          sourceIssuer
        );

        if (
          sourceReference
        ) {
          formData.append(
            "sourceReference",
            sourceReference
          );
        }

        if (
          metadata.validFrom
        ) {
          formData.append(
            "validFrom",
            `${metadata.validFrom}T00:00:00`
          );
        }

        if (
          metadata.expiresAt
        ) {
          formData.append(
            "expiresAt",
            `${metadata.expiresAt}T23:59:59`
          );
        }

        const response =
          await fetch(
            `${API_URL}/api/admin/universities/${universityId}/rosters`,
            {
              method:
                "POST",

              headers: {
                Authorization:
                  `Bearer ${token}`,
              },

              body:
                formData,
            }
          );

        if (
          response.status ===
          401
        ) {
          handleUnauthorized();

          return;
        }

        const data =
          await response
            .json()
            .catch(
              () =>
                null
            );

        if (
          !response.ok ||
          !data?.success
        ) {
          throw new Error(
            data?.message ||
              "Unable to import this university roster."
          );
        }

        setNotice(`Imported ${review.ready} rows. ${review.issues.length} excluded. Existing sources preserved.`);
        setHeld(review.issues.length?review:null);
        resetReview();setCurrentStudentsOnly(false);
        setSelectedFile(
          null
        );

        setPreview(
          null
        );

        setMetadata({
          ...EMPTY_METADATA,
        });

        if (
          fileInputRef.current
        ) {
          fileInputRef.current.value =
            "";
        }

        await loadRosterData(
          false
        );
      } catch (
        requestError
      ) {
        console.error(
          "Import university roster failed:",
          requestError
        );

        setError(
          requestError instanceof
            Error
            ? requestError.message
            : "Unable to import this university roster."
        );
      } finally {
        setImporting(
          false
        );
      }
    };

  const applySourceAction = async () => {
    if (!sourceAction || sourceBusy || sourceReason.trim().length < 20 || !sourceConfirmed) return;
    if (sourceAction.action === "certify" && sourceScope !== "institution" && sourceUnit.trim().length < 3) return;
    const selected = history.find((item) => item.id === sourceAction.id);
    if (!selected || selected.status !== "active") return;
    const approved = await campusMartConfirm({
      title: sourceAction.action === "archive" ? "Archive roster source" : "Certify student roster source",
      description: sourceAction.action === "archive"
        ? `Archive ${selected.originalFileName}? This removes its contribution to automatic verification, while preserving audit history and all other active rosters.\n\nReason: ${sourceReason}`
        : `Certify ${selected.originalFileName} for ${sourceScope} matching?\nScope: ${sourceUnit || "Whole institution"}\n\nOnly certify a genuinely authorised student register, not an attendance sheet.\n\nReason: ${sourceReason}`,
      confirmLabel: sourceAction.action === "archive" ? "Archive source" : "Certify source",
      danger: sourceAction.action === "archive",
    });
    if (!approved) return;
    setSourceBusy(true); setError(""); setNotice("");
    try {
      const url = `${API_URL}/api/admin/universities/${universityId}/rosters/${sourceAction.id}/${sourceAction.action === "archive" ? "archive" : "enable-verification"}`;
      const response = await fetch(url, {
        method:"POST",
        headers:{Authorization:`Bearer ${getAdminToken() || ""}`,"Content-Type":"application/json"},
        body:JSON.stringify(sourceAction.action === "archive"
          ? {reason:sourceReason.trim(),confirmed:true}
          : {reason:sourceReason.trim(),officialSourceConfirmed:true,scope:sourceScope,sourceUnit:sourceUnit.trim()}),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.success) throw new Error(body?.message || "Source operation failed.");
      setNotice(sourceAction.action === "archive" ? "Source archived. Other active rosters are unchanged." : "Source certified. Matching uses all eligible, valid sources and blocks conflicts.");
      setSourceAction(null); setSourceReason(""); setSourceConfirmed(false); setSourceUnit("");
      await loadRosterData(false);
      onCertificationChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update source.");
    } finally { setSourceBusy(false); }
  };

  return (
    <section className="min-w-0 rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-extrabold text-[#331524]">Student rosters</h2>
        <p className="mt-1 text-sm text-stone-600">Review entries, fix mistakes or import only the ready rows.</p></div>
        <span className="rounded-full bg-[#f6edf1] px-3 py-1.5 text-xs font-bold text-[#601e38]">{history.filter(h=>h.status==="active").length} active {history.filter(h=>h.status==='active').length===1?'source':'sources'}</span>
      </header>
      {held && <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-stone-600">Last import · {held.issues.length} excluded. Save them before leaving.
      <button className="font-bold underline" type="button" onClick={()=>downloadIssues(held)}>Download rejected CSV</button>
      <button type="button" onClick={()=>setHeld(null)}>Dismiss</button></div>}
      {error ? (
        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold leading-6 text-red-700">
          {error}
        </div>
      ) : null}

      {notice ? (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold leading-6 text-emerald-700">
          {notice}
        </div>
      ) : null}

      {loadingData ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-950" />

          <p className="mt-3 text-sm font-semibold text-slate-500">
            Loading roster information...
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#bc98a8] bg-[#fcf8fa] p-4">
              <div className="min-w-0 flex-1">
                <h3 className="break-all text-sm font-bold text-[#521831]">{selectedFile?selectedFile.name:"Choose a student CSV"}</h3>
                <p className="mt-1 text-xs leading-5 text-stone-600">{selectedFile?formatFileSize(selectedFile.size):"Include a matric number and full name or separate names. Extra columns are ignored. Up to 10 MB."}</p>
              </div>
              <input hidden ref={fileInputRef} type="file" accept=".csv,text/csv" onChange={e=>chooseFile(e.target.files?.[0]??null)}/>
              {selectedFile?<div className="flex flex-wrap gap-2">
                <button type="button" disabled={previewing||importing} className="rounded-lg border bg-white px-3 py-2 text-xs font-semibold" onClick={clearSelection}>Clear</button>
                <button type="button" disabled={previewing||importing||editing} onClick={()=>void previewRoster()} className="rounded-lg bg-[#601e38] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{previewing?"Checking…":review?"Recheck":"Preview roster"}</button>
              </div>:<button type="button" className="rounded-lg bg-[#601e38] px-4 py-2 text-sm font-bold text-white" onClick={()=>fileInputRef.current?.click()}>Choose CSV</button>}
            </div>
            {selectedFile&&<label className="mt-3 flex cursor-pointer items-start gap-2 text-xs leading-5 text-stone-600">
              <input className="mt-1 accent-[#601e38]" type="checkbox" checked={currentStudentsOnly} disabled={previewing||importing||editing} onChange={e=>{setCurrentStudentsOnly(e.target.checked);setPreview(null);setPrepared(null);setReview(null)}}/>
              <span><strong>Official current students only.</strong> Select only with university confirmation. Leave unchecked for waitlists.</span>
            </label>}
            {review&&<RosterReviewPanel review={review} busy={previewing||importing} official={currentStudentsOnly} onEdit={setEditing} confirmed={!!preview?.valid} overlap={preview?.overlap} save={(n,v)=>void previewRoster({...corrections.current,[n]:v})}/>}
            {preview?.valid ? (
              <div className="mt-6 border-t border-slate-200 pt-6">
                <p className="text-sm font-bold text-slate-950">
                  Source details
                </p>

                <p className="mt-1 text-sm leading-6 text-slate-500">
                  Session and issuer are required. Choose Automatic checks under Verification and save to approve this CSV.
                </p>

                <div className="mt-5 grid gap-5 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-700">
                    Academic session

                    <input
                      value={
                        metadata.academicSession
                      }
                      onChange={(
                        event
                      ) =>
                        setMetadata(
                          (
                            current
                          ) => ({
                            ...current,

                            academicSession:
                              event.target.value,
                          })
                        )
                      }
                      placeholder="2026/2027"
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-slate-950"
                    />
                  </label>

                  <label className="text-sm font-semibold text-slate-700">
                    Source issuer

                    <input
                      value={
                        metadata.sourceIssuer
                      }
                      onChange={(
                        event
                      ) =>
                        setMetadata(
                          (
                            current
                          ) => ({
                            ...current,

                            sourceIssuer:
                              event.target.value,
                          })
                        )
                      }
                      placeholder="University Registry"
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-slate-950"
                    />
                  </label>

                  <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
                    Source reference
                    <span className="ml-1 font-normal text-slate-400">
                      optional
                    </span>

                    <input
                      value={
                        metadata.sourceReference
                      }
                      onChange={(
                        event
                      ) =>
                        setMetadata(
                          (
                            current
                          ) => ({
                            ...current,

                            sourceReference:
                              event.target.value,
                          })
                        )
                      }
                      placeholder="Registry export reference, memo number, authorised contact reference..."
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-slate-950"
                    />
                  </label>

                  <label className="text-sm font-semibold text-slate-700">
                    Valid from
                    <span className="ml-1 font-normal text-slate-400">
                      optional
                    </span>

                    <input
                      type="date"
                      value={
                        metadata.validFrom
                      }
                      onChange={(
                        event
                      ) =>
                        setMetadata(
                          (
                            current
                          ) => ({
                            ...current,

                            validFrom:
                              event.target.value,
                          })
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-slate-950"
                    />
                  </label>

                  <label className="text-sm font-semibold text-slate-700">
                    Expires
                    <span className="ml-1 font-normal text-slate-400">
                      optional
                    </span>

                    <input
                      type="date"
                      value={
                        metadata.expiresAt
                      }
                      onChange={(
                        event
                      ) =>
                        setMetadata(
                          (
                            current
                          ) => ({
                            ...current,

                            expiresAt:
                              event.target.value,
                          })
                        )
                      }
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-950 outline-none focus:border-slate-950"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  disabled={
                    !canImport || editing || previewing || !prepared ||
                    importing
                  }
                  onClick={() =>
                    void importRoster()
                  }
                  className="mt-5 w-full rounded-xl bg-[#601e38] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#48162a] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {importing
                    ? "Importing roster..."
                    : `Import ${preview.acceptedRecordCount} valid records`}
                </button>
              </div>
            ) : null}
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">
                  Audit history
                </p>

                <h3 className="mt-2 text-lg font-bold text-slate-950">
                  Roster sources and history
                </h3>
              </div>

              <span className="text-sm font-semibold text-slate-500">
                {history.length}{" "}
                import
                {history.length ===
                1
                  ? ""
                  : "s"}
              </span>
            </div>

            {history.length ===
            0 ? (
              <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                No roster import history yet.
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {history.map(
                  (
                    item
                  ) => (
                    <div
                      key={
                        item.id
                      }
                      className="rounded-xl border border-slate-200 p-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-950">
                              {
                                item.academicSession
                              }
                            </p>

                            <span
                              className={`rounded-full border px-2.5 py-1 text-xs font-bold ${statusClasses(
                                item.status
                              )}`}
                            >
                              {statusLabel(
                                item.status
                              )}
                            </span>
                          </div>

                          <p className="mt-1 text-sm text-slate-500">
                            {
                              item.sourceIssuer
                            }
                          </p>

                          <p className="mt-1 break-all text-xs text-slate-400">
                            {
                              item.originalFileName
                            }
                          </p>
                        </div>

                        <div className="text-left sm:text-right">
                          <p className="text-sm font-bold text-slate-950">
                            {
                              item.recordCount
                            }{" "}
                            records
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            Imported{" "}
                            {formatDateTime(
                              item.importedAt
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-3 text-xs sm:grid-cols-3">
                        <div className="rounded-lg bg-emerald-50 p-3 text-emerald-800">
                          <span className="font-bold">
                            {
                              item.activeRecordCount
                            }
                          </span>{" "}
                          active
                        </div>

                        <div className="rounded-lg bg-slate-100 p-3 text-slate-700">
                          <span className="font-bold">
                            {
                              item.inactiveRecordCount
                            }
                          </span>{" "}
                          inactive or unverified
                        </div>

                        <div className="rounded-lg bg-slate-50 p-3 text-slate-600">
                          Expires{" "}
                          <span className="font-bold">
                            {formatDate(
                              item.expiresAt
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.trustedForAutomatedVerification ? (
                            <span className="rounded-full bg-emerald-100 px-3 py-1 font-bold text-emerald-800">Approved · {item.rosterScope==="unspecified"?"CSV":item.rosterScope || "institution"}{item.sourceUnit ? ` · ${item.sourceUnit}` : ""}</span>
                          ) : <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">Awaiting approval</span>}
                        </div>
                        {item.status === "active" && <div className="flex gap-2">
                          {item.activeRecordCount > 0 && (!item.validFrom||Date.parse(item.validFrom)<=Date.now()) && (!item.expiresAt||Date.parse(item.expiresAt)>Date.now()) && !item.trustedForAutomatedVerification && <button type="button" onClick={() => {setSourceAction({id:item.id,action:"certify"});setSourceReason("");setSourceConfirmed(false);}}
                            className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">Certify official register</button>}
                          <button type="button" onClick={() => {setSourceAction({id:item.id,action:"archive"});setSourceReason("");setSourceConfirmed(false);}}
                            className="rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-800">Archive</button>
                        </div>}
                      </div>
                      {item.status==="active"&&item.activeRecordCount===0&&<p className="mt-3 rounded-lg bg-stone-50 p-3 text-xs leading-5 text-stone-700">Entries without a status can match by full name and matric number after approval under Verification. Explicitly inactive entries stay blocked.</p>}
                      {item.status==="active"&&item.activeRecordCount>0&&((item.validFrom&&Date.parse(item.validFrom)>Date.now())||(item.expiresAt&&Date.parse(item.expiresAt)<=Date.now()))&&<p className="mt-3 text-xs text-amber-900">Outside the valid dates for automatic checks.</p>}
                      {sourceAction?.id === item.id && <div className="mt-3 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
                        <div className="font-bold">{sourceAction.action === "archive" ? "Archive this source" : "Approve trusted student register"}</div>
                        {sourceAction.action === "certify" && <>
                          <label className="block text-xs font-semibold">Authorised coverage</label>
                          <select value={sourceScope} onChange={e => setSourceScope(e.target.value as typeof sourceScope)} className="w-full rounded-lg border border-slate-300 bg-white p-2">
                            <option value="department">Department</option><option value="faculty">Faculty</option><option value="institution">Whole institution</option>
                          </select>
                          {sourceScope !== "institution" && <input value={sourceUnit} onChange={e => setSourceUnit(e.target.value)} placeholder="Official department or faculty name" className="w-full rounded-lg border border-slate-300 bg-white p-2"/>}
                          <p className="text-xs text-amber-900">Certifying this source immediately turns on automatic checks for covered students. Confirm only with evidence from the university. Waitlists and attendance lists do not qualify.</p>
                        </>}
                        <textarea value={sourceReason} onChange={e => setSourceReason(e.target.value)} rows={2} placeholder="Source authority, evidence, reason (minimum 20 characters)" className="w-full rounded-lg border border-slate-300 bg-white p-2"/>
                        <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={sourceConfirmed} onChange={e => setSourceConfirmed(e.target.checked)}/>
                          <span>{sourceAction.action === "archive" ? "I confirm this source should stop contributing to automatic matching." : "I confirm this source is an authorised current student register for the scope selected."}</span>
                        </label>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setSourceAction(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2">Cancel</button>
                          <button type="button" disabled={sourceBusy || !sourceConfirmed || sourceReason.trim().length < 20 || (sourceAction.action === "certify" && sourceScope !== "institution" && sourceUnit.trim().length < 3)} onClick={() => void applySourceAction()} className="rounded-lg bg-slate-950 px-4 py-2 font-bold text-white disabled:opacity-40">{sourceBusy ? "Saving..." : "Review and confirm"}</button>
                        </div>
                      </div>}

                      {item.failureReason ? (
                        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm leading-6 text-red-700">
                          {
                            item.failureReason
                          }
                        </div>
                      ) : null}
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}