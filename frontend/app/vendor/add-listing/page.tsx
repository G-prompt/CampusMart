"use client";

import {
  ChangeEvent,
  FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";

import Link from "next/link";

import {
  useRouter,
} from "next/navigation";

import PageShell from "@/components/common/PageShell";
import ProductOptionsEditor from "@/components/common/ProductOptionsEditor";

import {
  useAuth,
} from "@/components/common/AuthContext";

import {
  categories,
  isServiceCategory,
  serviceCategories,
} from "@/lib/products";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:5000";

const MAX_IMAGES = 6;

type SellerNextAction =
  | "not_a_seller"
  | "complete_university_details"
  | "add_matric_number"
  | "verify_student_identity"
  | "complete_seller_profile"
  | "seller_access_pending"
  | "seller_access_restricted"
  | "seller_access_suspended"
  | "ready_to_sell";

type SellerRequirement = {
  key: string;
  label: string;
  complete: boolean;
  required: boolean;
};

type SellerEligibility = {
  canSell: boolean;

  nextRequiredAction:
    SellerNextAction;

  message: string;

  requirements:
    SellerRequirement[];
};

function getSetupAction(
  action:
    SellerNextAction
) {
  switch (
    action
  ) {
    case "complete_university_details":
      return {
        label:
          "Add university details",
        href:
          "/profile",
      };

    case "add_matric_number":
      return {
        label:
          "Add matric number",
        href:
          "/profile",
      };

    case "verify_student_identity":
      return {
        label:
          "Complete verification",
        href:
          "/vendor/dashboard#verify",
      };

    case "complete_seller_profile":
      return {
        label:
          "Complete seller profile",
        href:
          "/profile",
      };

    default:
      return {
        label:
          "Review seller setup",
        href:
          "/profile",
      };
  }
}

export default function Page() {
  const router =
    useRouter();

  const {
    user,
    openAuth,
  } =
    useAuth();

  const [
    eligibility,
    setEligibility,
  ] =
    useState<
      SellerEligibility | null
    >(
      null
    );

  const [
    checkingEligibility,
    setCheckingEligibility,
  ] =
    useState(
      true
    );

  const [
    eligibilityError,
    setEligibilityError,
  ] =
    useState(
      ""
    );

  const [
    title,
    setTitle,
  ] =
    useState(
      ""
    );

  const [
    category,
    setCategory,
  ] =
    useState(
      ""
    );

  const [
    listingType,
    setListingType,
  ] =
    useState<"product" | "service">(
      "product"
    );

  const [
    price,
    setPrice,
  ] =
    useState(
      ""
    );

  const [
    description,
    setDescription,
  ] =
    useState(
      ""
    );

  const [
    portfolioUrl,
    setPortfolioUrl,
  ] =
    useState(
      ""
    );

  const [
    imageFiles,
    setImageFiles,
  ] =
    useState<File[]>(
      []
    );

  const [
    sizes,
    setSizes,
  ] =
    useState<string[]>(
      []
    );

  const [
    colors,
    setColors,
  ] =
    useState<string[]>(
      []
    );

  const [
    error,
    setError,
  ] =
    useState(
      ""
    );

  const [
    publishing,
    setPublishing,
  ] =
    useState(
      false
    );

  useEffect(() => {
    if (
      user?.role !==
      "vendor"
    ) {
      setEligibility(
        null
      );

      setCheckingEligibility(
        false
      );

      return;
    }

    const controller =
      new AbortController();

    const load =
      async () => {
        try {
          setCheckingEligibility(
            true
          );

          setEligibilityError(
            ""
          );

          const token =
            localStorage.getItem(
              "campusmart-token"
            );

          if (
            !token
          ) {
            throw new Error(
              "Your session could not be verified."
            );
          }

          const response =
            await fetch(
              `${API_URL}/api/vendor/eligibility`,
              {
                headers: {
                  Authorization:
                    `Bearer ${token}`,
                },

                signal:
                  controller.signal,

                cache:
                  "no-store",
              }
            );

          const data =
            await response.json();

          if (
            !response.ok ||
            !data.success
          ) {
            throw new Error(
              data.message ||
                "Unable to check seller access."
            );
          }

          setEligibility(
            data.eligibility
          );
        } catch (
          requestError
        ) {
          if (
            requestError instanceof
              DOMException &&
            requestError.name ===
              "AbortError"
          ) {
            return;
          }

          setEligibilityError(
            requestError instanceof
              Error
              ? requestError.message
              : "Unable to check seller access."
          );
        } finally {
          if (
            !controller.signal
              .aborted
          ) {
            setCheckingEligibility(
              false
            );
          }
        }
      };

    void load();

    return () =>
      controller.abort();
  }, [
    user,
  ]);

  const imagePreviews =
    useMemo(
      () =>
        imageFiles.map(
          (
            file
          ) =>
            URL.createObjectURL(
              file
            )
        ),
      [
        imageFiles,
      ]
    );

  useEffect(() => {
    return () => {
      imagePreviews.forEach(
        (
          preview
        ) =>
          URL.revokeObjectURL(
            preview
          )
      );
    };
  }, [
    imagePreviews,
  ]);

  const handleImages =
    (
      event:
        ChangeEvent<HTMLInputElement>
    ) => {
      setError(
        ""
      );

      const files =
        Array.from(
          event.target.files ??
            []
        );

      if (
        files.length >
        MAX_IMAGES
      ) {
        setError(
          "Choose a maximum of 6 images: 1 main image and up to 5 preview images."
        );

        event.target.value =
          "";

        return;
      }

      const invalid =
        files.find(
          (
            file
          ) =>
            ![
              "image/jpeg",
              "image/png",
              "image/webp",
              "image/avif",
            ].includes(
              file.type
            ) ||
            file.size >
              5 *
                1024 *
                1024
        );

      if (
        invalid
      ) {
        setError(
          "Images must be JPG, PNG, WebP or AVIF and no larger than 5 MB each."
        );

        event.target.value =
          "";

        return;
      }

      setImageFiles(
        files
      );

    };

  const submit =
    async (
      event:
        FormEvent<HTMLFormElement>
    ) => {
      event.preventDefault();

      setError(
        ""
      );

      if (
        user?.role !==
        "vendor"
      ) {
        setError(
          "Seller access is required."
        );

        return;
      }

      if (
        !eligibility?.canSell
      ) {
        setError(
          eligibility?.message ||
            "Complete your seller setup before publishing."
        );

        return;
      }

      const numericPrice =
        Number(
          price
        );

      if (
        !title.trim() ||
        !description.trim() ||
        !Number.isFinite(
          numericPrice
        ) ||
        numericPrice <=
          0
      ) {
        setError(
          "Add a title, description and valid price."
        );

        return;
      }

      if (
        imageFiles.length === 0
      ) {
        setError(
          listingType === "service"
            ? "Add a main photo of your service or previous work."
            : "Every product listing needs a main image."
        );

        return;
      }

      const token =
        localStorage.getItem(
          "campusmart-token"
        );

      if (
        !token
      ) {
        setError(
          "Your session has expired. Sign in again."
        );

        return;
      }

      try {
        setPublishing(
          true
        );

        const formData =
          new FormData();

        formData.append(
          "title",
          title.trim()
        );

        formData.append(
          "category",
          category
        );

        formData.append(
          "price",
          String(
            numericPrice
          )
        );

        formData.append(
          "description",
          description.trim()
        );

        if(listingType === "service") formData.append(
          "portfolioUrl",
          portfolioUrl.trim()
        );

        formData.append(
          "sizes",
          JSON.stringify(
            sizes
          )
        );

        formData.append(
          "colors",
          JSON.stringify(
            colors
          )
        );

        imageFiles.forEach(
          (
            file
          ) =>
            formData.append(
              "images",
              file
            )
        );

        const response =
          await fetch(
            `${API_URL}/api/products`,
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

        const data =
          await response.json();

        if (
          data.eligibility
        ) {
          setEligibility(
            data.eligibility
          );
        }

        if (
          !response.ok ||
          !data.success
        ) {
          throw new Error(
            data.message ||
              "Unable to publish listing."
          );
        }

        window.dispatchEvent(
          new CustomEvent(
            "campusmart-toast",
            {
              detail: {
                message:
                  listingType === "service"
                    ? "Service published"
                    : "Product published",
              },
            }
          )
        );

        router.push(
          `/marketplace/products/${data.product.id}`
        );
      } catch (
        publishError
      ) {
        setError(
          publishError instanceof
            Error
            ? publishError.message
            : "Unable to publish listing."
        );
      } finally {
        setPublishing(
          false
        );
      }
    };

  if (
    user?.role !==
    "vendor"
  ) {
    return (
      <PageShell
        title="Add listing"
        description="Publish something for students to discover."
      >
        <section className="site-card max-w-xl p-7 text-center">
          <h2 className="text-2xl font-black">
            Seller access required
          </h2>

          <p className="mt-3 text-sm leading-6 text-slate-600">
            Sign in with your seller-enabled CampusMart account before publishing a listing.
          </p>

          <button
            type="button"
            onClick={() =>
              openAuth(
                "login",
                "vendor"
              )
            }
            className="mt-6 rounded-xl bg-accent-400 px-5 py-3 text-sm font-black"
          >
            Sign in
          </button>
        </section>
      </PageShell>
    );
  }

  if (
    checkingEligibility
  ) {
    return (
      <PageShell
        title="Add listing"
        description="Publish something for students to discover."
      >
        <div className="site-card max-w-3xl animate-pulse p-8">
          <div className="h-7 w-56 rounded bg-slate-200" />
          <div className="mt-4 h-4 w-full max-w-lg rounded bg-slate-100" />
        </div>
      </PageShell>
    );
  }

  if (
    eligibilityError
  ) {
    return (
      <PageShell
        title="Add listing"
        description="Publish something for students to discover."
      >
        <section className="site-card max-w-xl p-7">
          <h2 className="text-xl font-black">
            Seller access unavailable
          </h2>

          <p className="mt-3 text-sm text-red-600">
            {
              eligibilityError
            }
          </p>
        </section>
      </PageShell>
    );
  }

  if (
    eligibility &&
    !eligibility.canSell
  ) {
    const action =
      getSetupAction(
        eligibility.nextRequiredAction
      );

    return (
      <PageShell
        title="Add listing"
        description="Publish something for students to discover."
      >
        <section className="site-card max-w-2xl p-7">
          <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-700">
            Seller setup
          </p>

          <h2 className="mt-2 text-2xl font-black">
            Finish your seller requirements
          </h2>

          <p className="mt-3 text-sm leading-6 text-slate-600">
            {
              eligibility.message
            }
          </p>

          <div className="mt-5 space-y-2">
            {eligibility.requirements?.map(
              (
                requirement
              ) => (
                <div
                  key={
                    requirement.key
                  }
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm"
                >
                  <span className="font-semibold">
                    {
                      requirement.label
                    }
                  </span>

                  <span
                    className={
                      requirement.complete
                        ? "font-bold text-emerald-600"
                        : requirement.required
                          ? "font-bold text-amber-700"
                          : "text-slate-400"
                    }
                  >
                    {requirement.complete
                      ? "✓ Complete"
                      : requirement.required
                        ? "Required"
                        : "Optional"}
                  </span>
                </div>
              )
            )}
          </div>

          <Link
            href={
              action.href
            }
            className="mt-6 inline-flex rounded-xl bg-accent-400 px-5 py-3 text-sm font-black"
          >
            {
              action.label
            }
          </Link>
        </section>
      </PageShell>
    );
  }

  const product = listingType === "product";
  const choices = product ? categories.filter(c => !isServiceCategory(c)) : serviceCategories;
  return (
    <PageShell title="Add listing" description="">
      <form className="cm-compose" onSubmit={submit}>
        <div className="cm-kind" role="group" aria-label="Listing type">
          {(["product","service"] as const).map(type =>
            <button key={type} type="button" aria-pressed={type === listingType}
              onClick={() => {
                if (type === listingType) return;
                setListingType(type);
                setCategory("");
                setSizes([]);
                setColors([]);
              }}>{type === "product" ? "Product" : "Service"}</button>)}
        </div>
        <div>
          <label className="cm-upload">
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif"
              className="sr-only" onChange={event => { handleImages(event); event.target.value = ""; }} />
            <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
              <path d="M3 7h4l2-3h6l2 3h4v13H3z" strokeLinejoin="round"/><circle cx="12" cy="13" r="4"/>
            </svg>
            <span>{imageFiles.length ? "Replace photos" : "Add photos"}
              <small>Up to 6 · 5 MB each · First photo is the cover</small></span>
          </label>
          {imagePreviews.length > 0 && <div className="cm-pics">
            {imagePreviews.map((src,i) => <div key={src}>
              <img src={src} alt={i ? "Photo " + (i+1) : "Cover"} />
              <button type="button" aria-label={"Remove photo " + (i+1)}
                onClick={() => setImageFiles(files => files.filter((_,j) => i !== j))}>×</button>
            </div>)}
          </div>}
        </div>
        <label className="cm-listing-field">{product ? "Product name" : "Service name"}
          <input required value={title} onChange={e => setTitle(e.target.value)} placeholder={product ? "e.g. Red sweater vest" : "e.g. Graduation photography"} />
        </label>
        <label className="cm-listing-field">Category
          <select required value={category} onChange={e => setCategory(e.target.value)}>
            <option value="" disabled>Choose a category</option>
            {choices.filter(c => c !== "All").map(c => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="cm-listing-field">Price (₦)
          <input type="number" required min="1" inputMode="numeric" value={price} onChange={e => setPrice(e.target.value)} placeholder="15000" />
        </label>
        <label className="cm-listing-field">Description
          <textarea required rows={3} value={description} onChange={e => setDescription(e.target.value)}
            placeholder={product ? "Condition, fit and what’s included" : "What’s included and how long it takes"} />
        </label>
        {product && <details>
          <summary>Sizes &amp; colours <small>{sizes.length + colors.length || "Optional"}</small></summary>
          <ProductOptionsEditor sizes={sizes} colors={colors} onSizesChange={setSizes} onColorsChange={setColors}/>
        </details>}
        {!product && <details onInvalidCapture={e => { e.currentTarget.open = true; }}>
          <summary>Portfolio link <small>Optional</small></summary>
          <label className="cm-listing-field">Portfolio URL
            <input type="url" maxLength={2048} value={portfolioUrl} onChange={e => setPortfolioUrl(e.target.value)} placeholder="https://" />
          </label>
        </details>}
        {error && <p role="alert" className="text-sm font-bold text-red-600">{error}</p>}
        <button className="cm-publish" type="submit" disabled={publishing}>{publishing ? "Publishing…" : "Publish listing"}</button>
      </form>
    </PageShell>
  );
}
