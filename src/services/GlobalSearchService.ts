interface SearchResultBase {
  id: string;
  title: string;
  slug: string;
  location?: string | null;
  city?: string | null;
  featured?: boolean;
}

export interface ProfessionalSearchResult extends SearchResultBase {
  type: "professional";
  image?: string | null;
  category?: string | null;
  subCategory?: string | null;
  experience?: number | null;
  rating?: number | null;
}

export interface PropertySearchResult extends SearchResultBase {
  type: "property-sale" | "property-rent";
  images?: string[] | null;
  price?: number | null;
  bedrooms?: string | null;
  bathrooms?: number | null;
  furnished?: string | null;
}

export type GlobalSearchResult =
  | ProfessionalSearchResult
  | PropertySearchResult;

export interface GlobalSearchCounts {
  professional: number;
  propertySale: number;
  propertyRent: number;
  total: number;
}

export interface GlobalSearchBody {
  status: boolean;
  message: string;
  data?: GlobalSearchResult[];
  counts?: GlobalSearchCounts;
  currentPage?: number;
  totalPages?: number;
}

// The API rejects anything shorter.
export const MIN_SEARCH_LENGTH = 2;

export const GlobalSearchService = {
  // Guest-accessible — no auth required. Searches professionals and
  // properties (sale + rent) together, through our own /api/global-search
  // route (see there for why). Resolves to null if the search failed.
  search: async (
    query: string,
    page = 1,
    signal?: AbortSignal,
  ): Promise<GlobalSearchBody | null> => {
    try {
      const params = new URLSearchParams({ q: query, page: String(page) });
      const res = await fetch(`/api/global-search?${params}`, { signal });
      const body = (await res.json()) as GlobalSearchBody | null;
      return res.ok && body?.status ? body : null;
    } catch {
      return null;
    }
  },
};

export default GlobalSearchService;
