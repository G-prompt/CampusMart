"use client";

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from "react";

import Link from "next/link";

import { useRouter } from "next/navigation";

import PageShell from "@/components/common/PageShell";
import ProductOptionsEditor from "@/components/common/ProductOptionsEditor";

import { useAuth } from "@/components/common/AuthContext";

import {
  categories,
  isServiceCategory,
  serviceCategories,
} from "@/lib/products";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

type Product = {
  id: number;
  isArchived?: boolean;
  title: string;
  category: string;
  price: number;
  description: string;
  images: string[];
  portfolioUrl?: string | null;
  sizes?: string[];
  colors?: string[];
};

type SellerEligibility = {
  canSell: boolean;
  message: string;
};

export default function Page() {
  const router = useRouter();

  const { user, openAuth } = useAuth();

  const [productId, setProductId] = useState<number | null>(null);

  const [product, setProduct] = useState<Product | null>(null);

  const [eligibility, setEligibility] = useState<SellerEligibility | null>(
    null,
  );

  const [title, setTitle] = useState("");

  const [category, setCategory] = useState("");

  const listingIsService = isServiceCategory(category);

  const [price, setPrice] = useState("");

  const [description, setDescription] = useState("");

  const [portfolioUrl, setPortfolioUrl] = useState("");

  const [sizes, setSizes] = useState<string[]>([]);

  const [colors, setColors] = useState<string[]>([]);

  const [imageFiles, setImageFiles] = useState<File[]>([]);

  const [loading, setLoading] = useState(true);

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

  useEffect(() => {
    const rawId = new URLSearchParams(window.location.search).get("id");

    const id = Number(rawId);

    if (!Number.isInteger(id) || id <= 0) {
      setLoading(false);

      setError("This edit link does not contain a valid listing ID.");

      return;
    }

    setProductId(id);
  }, []);

  useEffect(() => {
    if (!productId || user?.role !== "vendor") {
      if (user && user.role !== "vendor") {
        setLoading(false);
      }

      return;
    }

    const controller = new AbortController();

    const load = async () => {
      try {
        setLoading(true);

        const token = localStorage.getItem("campusmart-token");

        if (!token) {
          throw new Error("Your session has expired.");
        }

        const headers = {
          Authorization: `Bearer ${token}`,
        };

        const [productsResponse, eligibilityResponse] = await Promise.all([
          fetch(`${API_URL}/api/products/mine`, {
            headers,
            signal: controller.signal,
            cache: "no-store",
          }),

          fetch(`${API_URL}/api/vendor/eligibility`, {
            headers,
            signal: controller.signal,
            cache: "no-store",
          }),
        ]);

        const [productsData, eligibilityData] = await Promise.all([
          productsResponse.json(),
          eligibilityResponse.json(),
        ]);

        if (!productsResponse.ok || !productsData.success) {
          throw new Error(
            productsData.message || "Unable to load your listings.",
          );
        }

        if (!eligibilityResponse.ok || !eligibilityData.success) {
          throw new Error(
            eligibilityData.message || "Unable to check seller access.",
          );
        }

        const selected = (productsData.products as Product[]).find(
          (item) => item.id === productId,
        );

        if (!selected) {
          throw new Error(
            "This listing could not be found in your seller account.",
          );
        }

        setProduct(selected);

        setEligibility(eligibilityData.eligibility);

        setTitle(selected.title);

        setCategory(selected.category);

        setPrice(String(selected.price));

        setDescription(selected.description);

        setPortfolioUrl(selected.portfolioUrl ?? "");

        setSizes(selected.sizes ?? []);

        setColors(selected.colors ?? []);
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load listing.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void load();

    return () => controller.abort();
  }, [productId, user]);

  const imagePreviews = useMemo(
    () => imageFiles.map((file) => URL.createObjectURL(file)),
    [imageFiles],
  );

  useEffect(() => {
    return () => {
      imagePreviews.forEach((preview) => URL.revokeObjectURL(preview));
    };
  }, [imagePreviews]);

  const handleImages = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);

    if (files.length > 6) {
      setError("Choose a maximum of 6 replacement images.");

      event.target.value = "";

      return;
    }

    if (!files.length) return;
    if (
      files.some(
        (f) =>
          !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
            f.type,
          ) || f.size > 5 * 1024 * 1024,
      )
    ) {
      setError("Choose JPG, PNG, WebP or AVIF photos up to 5 MB each.");
      return;
    }
    setImageFiles(files);

    setError("");
  };

  const saveListing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!product || !productId || saving) {
      return;
    }

    if (!eligibility?.canSell) {
      setError(
        eligibility?.message ||
          "Your seller account is not currently eligible to edit listings.",
      );

      return;
    }

    const numericPrice = Number(price);

    if (
      !title.trim() ||
      !category.trim() ||
      !description.trim() ||
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      setError("Complete all required listing details.");

      return;
    }

    const token = localStorage.getItem("campusmart-token");

    if (!token) {
      setError("Your session has expired.");

      return;
    }

    try {
      setSaving(true);

      setError("");

      const formData = new FormData();

      formData.append("title", title.trim());

      formData.append("category", category);

      formData.append("price", String(numericPrice));

      formData.append("description", description.trim());

      formData.append("portfolioUrl", portfolioUrl.trim());

      formData.append("sizes", JSON.stringify(sizes));

      formData.append("colors", JSON.stringify(colors));

      imageFiles.forEach((file) => formData.append("images", file));

      const response = await fetch(`${API_URL}/api/products/${productId}`, {
        method: "PATCH",

        headers: {
          Authorization: `Bearer ${token}`,
        },

        body: formData,
      });

      const data = await response.json();

      if (data.eligibility) {
        setEligibility(data.eligibility);
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Unable to update listing.");
      }

      window.dispatchEvent(
        new CustomEvent("campusmart-toast", {
          detail: {
            message: "Listing updated",
          },
        }),
      );

      router.push("/vendor/listings");
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to update listing.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (user?.role !== "vendor") {
    return (
      <PageShell
        title="Edit listing"
        description="Update your CampusMart listing."
      >
        <section className="site-card max-w-lg p-7 text-center">
          <h2 className="text-2xl font-black">Seller access required</h2>

          <button
            type="button"
            onClick={() => openAuth("login", "vendor")}
            className="mt-6 rounded-xl bg-accent-400 px-5 py-3 text-sm font-black"
          >
            Sign in
          </button>
        </section>
      </PageShell>
    );
  }

  if (loading) {
    return (
      <PageShell
        title="Edit listing"
        description="Update your CampusMart listing."
      >
        <div className="site-card h-96 max-w-4xl animate-pulse bg-slate-100" />
      </PageShell>
    );
  }

  if (!product) {
    return (
      <PageShell
        title="Edit listing"
        description="Update your CampusMart listing."
      >
        <section className="site-card max-w-xl p-7 text-center">
          <h2 className="text-2xl font-black">Listing unavailable</h2>

          <p className="mt-3 text-sm text-slate-600">{error}</p>

          <Link
            href="/vendor/listings"
            className="mt-6 inline-flex rounded-xl bg-accent-400 px-5 py-3 text-sm font-black"
          >
            My listings
          </Link>
        </section>
      </PageShell>
    );
  }

  if (!eligibility?.canSell) {
    return (
      <PageShell
        title="Edit listing"
        description="Update your CampusMart listing."
      >
        <section className="max-w-2xl rounded-2xl border border-amber-200 bg-amber-50 p-7">
          <h2 className="text-2xl font-black text-amber-950">
            Editing is currently unavailable
          </h2>

          <p className="mt-3 text-sm leading-6 text-amber-800">
            {eligibility?.message ||
              "Complete your seller requirements before editing listings."}
          </p>

          <Link
            href="/profile"
            className="mt-6 inline-flex rounded-xl bg-accent-400 px-5 py-3 text-sm font-black"
          >
            Review seller setup
          </Link>
        </section>
      </PageShell>
    );
  }

  const currentType = listingIsService ? "service" : "product";
  const available = listingIsService
    ? serviceCategories
    : categories.filter((c) => !isServiceCategory(c));
  const choices = Array.from(new Set([...available, category].filter(Boolean)));
  return (
    <PageShell
      title="Edit listing"
      description=""
      actions={
        !product.isArchived && (
          <Link
            className="cm-wallet-link"
            href={`/marketplace/products/${product.id}`}
          >
            View listing
          </Link>
        )
      }
    >
      <form className="cm-compose" onSubmit={saveListing}>
        <div className="cm-kind" role="group" aria-label="Listing type">
          {(["product", "service"] as const).map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={type === currentType}
              onClick={() => {
                if (type === currentType) return;
                setCategory(
                  type === "service" ? serviceCategories[0] : "Technology",
                );
                setSizes([]);
                setColors([]);
              }}
            >
              {type === "product" ? "Product" : "Service"}
            </button>
          ))}
        </div>
        <div>
          {!imageFiles.length && (
            <div className="cm-pics mb-3">
              {product.images.map((src, i) => (
                <div key={i}>
                  <img
                    src={src}
                    alt={i ? "Current photo " + (i + 1) : "Current cover"}
                  />
                </div>
              ))}
            </div>
          )}
          <label className="cm-upload">
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="sr-only"
              onChange={(event) => {
                handleImages(event);
                event.target.value = "";
              }}
            />
            <svg
              aria-hidden="true"
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M3 7h4l2-3h6l2 3h4v13H3z" strokeLinejoin="round" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span>
              {imageFiles.length ? "Change selection" : "Replace photos"}
              <small>
                {imageFiles.length
                  ? "Saving replaces all current photos."
                  : "Optional · Up to 6 photos, 5 MB each"}
              </small>
            </span>
          </label>
          {imagePreviews.length > 0 && (
            <div className="cm-pics">
              {imagePreviews.map((src, i) => (
                <div key={src}>
                  <img src={src} alt={i ? "Photo " + (i + 1) : "Cover"} />
                  <button
                    type="button"
                    aria-label={"Remove photo " + (i + 1)}
                    onClick={() =>
                      setImageFiles((files) => files.filter((_, j) => i !== j))
                    }
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {imageFiles.length > 0 && (
            <button
              className="cm-wallet-link"
              type="button"
              onClick={() => setImageFiles([])}
            >
              Keep current photos
            </button>
          )}
        </div>
        <label className="cm-listing-field">
          {!listingIsService ? "Product name" : "Service name"}
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              !listingIsService
                ? "e.g. Red sweater vest"
                : "e.g. Graduation photography"
            }
          />
        </label>
        <label className="cm-listing-field">
          Category
          <select
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="" disabled>
              Choose a category
            </option>
            {choices
              .filter((c) => c !== "All")
              .map((c) => (
                <option key={c}>{c}</option>
              ))}
          </select>
        </label>
        <label className="cm-listing-field">
          Price (₦)
          <input
            type="number"
            required
            min="1"
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="15000"
          />
        </label>
        <label className="cm-listing-field">
          Description
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={
              !listingIsService
                ? "Condition, fit and what’s included"
                : "What’s included and how long it takes"
            }
          />
        </label>
        {!listingIsService && (
          <details>
            <summary>
              Sizes &amp; colours{" "}
              <small>{sizes.length + colors.length || "Optional"}</small>
            </summary>
            <ProductOptionsEditor
              sizes={sizes}
              colors={colors}
              onSizesChange={setSizes}
              onColorsChange={setColors}
            />
          </details>
        )}
        {(listingIsService || !!product.portfolioUrl) && (
          <details
            onInvalidCapture={(e) => {
              e.currentTarget.open = true;
            }}
          >
            <summary>
              Portfolio link <small>Optional</small>
            </summary>
            <label className="cm-listing-field">
              Portfolio URL
              <input
                type="url"
                maxLength={2048}
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://"
              />
            </label>
          </details>
        )}
        {error && (
          <p role="alert" className="text-sm font-bold text-red-600">
            {error}
          </p>
        )}
        <button className="cm-publish" type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        <Link className="text-center font-bold py-3" href="/vendor/listings">
          Cancel
        </Link>
      </form>
    </PageShell>
  );
}
