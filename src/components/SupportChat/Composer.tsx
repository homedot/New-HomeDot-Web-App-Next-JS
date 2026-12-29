"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import { AMENITY_CATALOG, type UploadedImage } from "@/screens/PropertyAddScreen/shared";
import MarketplaceScreenService, { type CreatePropertyAmenity } from "@/services/MarketplaceScreenService";
import { loadGoogleMapsScript, type GoogleMapsPlacePrediction } from "@/utils/loadGoogleMapsScript";
import type { Conversation } from "./conversation";
import { looksLikeQuestion } from "./engine/brain";
import { geocode } from "./lookups";
import type { Ask } from "./types";

const MAX_LENGTH = 1000;
const POPULAR = ["Kochi", "Kakkanad", "Aluva", "Thrissur", "Kottayam"];

/** The message box, which turns into a place search, photo picker or
 * checklist when the conversation needs one. */
export default function Composer({ chat, ask, active }: { chat: Conversation; ask: Ask; active: boolean }) {
  return (
    <div className="sc-composer">
      {ask.kind === "photos" && <Photos chat={chat} min={ask.min ?? MIN_PHOTOS} cover={!ask.min} />}
      {ask.kind === "amenities" && <Amenities chat={chat} />}
      <TextBox chat={chat} ask={ask} active={active} />
    </div>
  );
}

function TextBox({ chat, ask, active }: { chat: Conversation; ask: Ask; active: boolean }) {
  const [text, setText] = useState("");
  const [places, setPlaces] = useState<GoogleMapsPlacePrediction[]>([]);
  const [highlight, setHighlight] = useState(-1);
  const [busy, setBusy] = useState(false);
  /** What the last place lookup came to, for the line under the title. */
  const [searching, setSearching] = useState<"idle" | "looking" | "none">("idle");
  const [note, setNote] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lookup = useRef(0);
  const locating = ask.kind === "location";

  // Not on phones, where focusing would throw the keyboard over the chat.
  useEffect(() => {
    if (active && window.matchMedia("(hover: hover)").matches) box.current?.focus({ preventScroll: true });
  }, [active, ask]);

  useEffect(() => {
    if (locating) loadGoogleMapsScript().catch(() => {});
  }, [locating]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Grows with the message, up to a few lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [text]);

  const clear = () => {
    lookup.current++;
    if (timer.current) clearTimeout(timer.current);
    setText("");
    setPlaces([]);
    setHighlight(-1);
    setNote(null);
    setSearching("idle");
  };

  const change = (value: string) => {
    setText(value);
    setNote(null);
    if (!locating) return;
    setHighlight(-1);
    if (timer.current) clearTimeout(timer.current);
    const id = ++lookup.current;
    if (value.trim().length < 2) {
      setPlaces([]);
      setSearching("idle");
      return;
    }
    setSearching("looking");
    timer.current = setTimeout(async () => {
      try {
        const google = await loadGoogleMapsScript();
        new google.maps.places.AutocompleteService().getPlacePredictions({ input: value.trim(), componentRestrictions: { country: "in" } }, (found, status) => {
          if (id !== lookup.current) return;
          const some = status === "OK" && found ? found.slice(0, 5) : [];
          setPlaces(some);
          setSearching(some.length ? "idle" : "none");
        });
      } catch {
        // Enter still looks the typed place up (see choose).
        if (id === lookup.current) setSearching("idle");
      }
    }, 250);
  };

  const choose = async (request: Parameters<typeof geocode>[0], sorry: string) => {
    setBusy(true);
    setPlaces([]);
    const place = await geocode(request);
    setBusy(false);
    if (!place) {
      setNote(sorry);
      return;
    }
    clear();
    chat.pickPlace(place);
  };

  const submit = () => {
    const value = text.trim();
    if (!value || busy) return;
    // "cancel", "back", "yes, same place" and questions are for the chat.
    const loose = ask.kind === "location" && ask.loose && highlight < 0;
    if (locating && !loose && !looksLikeQuestion(value) && !/^(cancel|stop|exit|quit|back|go back|previous|never ?mind|yes|same|(yes,? )?same (place|location))$/i.test(value)) {
      const top = places[Math.max(0, highlight)];
      void choose(top ? { placeId: top.place_id } : { address: value }, "I couldn't find that place. Try a nearby town or landmark.");
      return;
    }
    clear();
    chat.send(value);
  };

  const locateMe = () => {
    if (!navigator.geolocation) {
      setNote("Your browser can't share a location. Type your area instead.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => void choose({ location: { lat: coords.latitude, lng: coords.longitude } }, "I couldn't work out your address. Type your area instead."),
      () => {
        setBusy(false);
        setNote("Location is blocked in your browser. Type your area instead.");
      },
      { timeout: 10000 },
    );
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter that confirms an input-method suggestion isn't a send.
    if (e.nativeEvent.isComposing) return;
    if (places.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setHighlight((h) => (h + (e.key === "ArrowDown" ? 1 : -1) + places.length) % places.length);
    } else if (places.length && e.key === "Escape") {
      e.stopPropagation();
      setPlaces([]);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const placeholder = ask.kind === "photos" ? "Or type a question…" : ask.kind === "amenities" ? "Or type your own…" : ask.placeholder;

  return (
    <>
      {ask.kind === "location" && (
        <div className="sc-place">
          <div className="sc-place-head">
            <span aria-hidden="true">
              <Icon name="location" size={18} strokeWidth={2} />
            </span>
            <strong>{ask.label ?? "Search your location"}</strong>
            <small aria-live="polite">{busy ? "Finding that place…" : places.length ? "Choose the right one" : searching === "looking" ? "Searching…" : searching === "none" ? "No match. Try a nearby town or landmark" : "Type below, then pick from the list"}</small>
          </div>
          {places.length > 0 ? (
            <ul className="sc-places" role="listbox" id="sc-places" aria-label="Places">
              {places.map((p, i) => {
                const [name, ...rest] = p.description.split(", ");
                return (
                  <li key={p.place_id} id={`sc-place-${i}`} role="option" aria-selected={i === highlight} className={i === highlight ? "is-on" : undefined} style={{ animationDelay: `${i * 35}ms` }} onMouseDown={(e) => e.preventDefault()} onClick={() => void choose({ placeId: p.place_id }, "I couldn't open that place. Try another one nearby.")}>
                    <Icon name="location" size={16} />
                    <span>
                      <b>{name}</b>
                      {rest.length > 0 && <small>{rest.join(", ")}</small>}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            !text && (
              <div className="sc-place-quick">
                <button type="button" className="sc-locate" onClick={locateMe} disabled={busy}>
                  {busy ? <span className="sc-spin" /> : <Icon name="compass" size={16} strokeWidth={2} />} Use my current location
                </button>
                {/* A search already offers towns as quick replies. */}
                {!ask.loose &&
                  POPULAR.map((town) => (
                    <button key={town} type="button" disabled={busy} onClick={() => void choose({ address: `${town}, Kerala` }, "I couldn't open that place. Try typing it instead.")}>
                      {town}
                    </button>
                  ))}
              </div>
            )
          )}
        </div>
      )}
      {note && (
        <p className="sc-note" role="alert">
          {note}
        </p>
      )}
      <div className={`sc-input${locating ? " is-place" : ""}`}>
        {locating && (
          <span className="sc-input-icon" aria-hidden="true">
            <Icon name="search" size={18} strokeWidth={2} />
          </span>
        )}
        <textarea
          ref={box}
          rows={1}
          value={text}
          maxLength={MAX_LENGTH}
          placeholder={busy ? "Finding that place…" : placeholder}
          aria-label={ask.kind === "location" ? (ask.label ?? "Search your location") : "Message"}
          aria-controls={locating && places.length ? "sc-places" : undefined}
          aria-activedescendant={highlight >= 0 ? `sc-place-${highlight}` : undefined}
          onChange={(e) => change(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="sc-send" onClick={submit} disabled={!text.trim() || busy} aria-label={locating ? "Search this place" : "Send"}>
          {busy ? <span className="sc-spin" /> : <Icon name={locating ? "arrow" : "send"} size={19} strokeWidth={2} />}
        </button>
      </div>
    </>
  );
}

function Amenities({ chat }: { chat: Conversation }) {
  const [picked, setPicked] = useState<CreatePropertyAmenity[]>([]);
  return (
    <div className="sc-panel">
      <div className="sc-ticks">
        {AMENITY_CATALOG.filter((a) => a.title !== "Others").map((a) => {
          const on = picked.some((p) => p.id === a.id);
          return (
            <button key={a.id} type="button" aria-pressed={on} onClick={() => setPicked((p) => (on ? p.filter((x) => x.id !== a.id) : [...p, a]))}>
              {on && <Icon name="check" size={13} strokeWidth={2.6} />} {a.title}
            </button>
          );
        })}
      </div>
      <button type="button" className="sc-panel-go" disabled={!picked.length} onClick={() => chat.pickAmenities(picked)}>
        {picked.length ? `Continue with ${picked.length}` : "Pick at least one"}
      </button>
    </div>
  );
}

// Same limits as the full form's ImagesStep.
const MIN_PHOTOS = 4;
const MAX_PHOTOS = 20;
const MAX_MB = 10;

interface Shot {
  key: string;
  url: string;
  file?: File;
  id?: string;
  status: "uploading" | "done" | "error";
}

function Photos({ chat, min, cover }: { chat: Conversation; min: number; cover: boolean }) {
  const [shots, setShots] = useState<Shot[]>(() => chat.currentImages().map((i) => ({ key: i.id, url: i.url, id: i.id, status: "done" })));
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (shot: Shot) => {
    const res = await MarketplaceScreenService.uploadPropertyImage(shot.file!);
    const id = res.success && res.data?.status ? res.data.data?._id : undefined;
    setShots((all) => all.map((s) => (s.key === shot.key ? { ...s, id, status: id ? "done" : "error" } : s)));
  };

  const add = (files: FileList | null) => {
    const all = Array.from(files ?? []);
    const good = all.filter((f) => f.type.startsWith("image/") && f.size <= MAX_MB * 1024 * 1024);
    const fits = good.slice(0, Math.max(0, MAX_PHOTOS - shots.length));
    setNote(good.length < all.length ? `Some files were skipped. Photos must be images up to ${MAX_MB} MB.` : fits.length < good.length ? `You can add up to ${MAX_PHOTOS} photos.` : null);
    const added = fits.map((file): Shot => {
      const url = URL.createObjectURL(file);
      chat.trackPreview(url);
      return { key: url, url, file, status: "uploading" };
    });
    setShots((s) => [...s, ...added]);
    added.forEach((s) => void upload(s));
  };

  const done = shots.filter((s): s is Shot & { id: string } => s.status === "done" && !!s.id);
  const uploading = shots.some((s) => s.status === "uploading");
  const short = min - done.length;

  return (
    <div className="sc-panel">
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="sc-shots">
        {shots.map((s, i) => (
          <div key={s.key} className={`is-${s.status}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.url} alt={`Photo ${i + 1}`} />
            {cover && i === 0 && s.status === "done" && <em>Cover</em>}
            {s.status === "uploading" && <span className="sc-spin" />}
            {s.status === "error" && (
              <button
                type="button"
                className="sc-retry"
                onClick={() => {
                  setShots((all) => all.map((x) => (x.key === s.key ? { ...x, status: "uploading" } : x)));
                  void upload(s);
                }}
              >
                Retry
              </button>
            )}
            <button type="button" className="sc-remove" aria-label={`Remove photo ${i + 1}`} onClick={() => setShots((all) => all.filter((x) => x.key !== s.key))}>
              <Icon name="close" size={11} strokeWidth={3} />
            </button>
          </div>
        ))}
        {shots.length < MAX_PHOTOS && (
          <button type="button" className="sc-add" onClick={() => input.current?.click()}>
            <Icon name="camera" size={20} />
            Add photos
          </button>
        )}
      </div>
      {note && (
        <p className="sc-note" role="alert">
          {note}
        </p>
      )}
      <button type="button" className="sc-panel-go" disabled={uploading || short > 0} onClick={() => chat.pickPhotos(done.map((s): UploadedImage => ({ id: s.id, url: s.url })))}>
        {uploading ? "Uploading…" : short > 0 ? `Add ${short}${done.length ? " more" : ""} photo${short === 1 ? "" : "s"}` : `Continue with ${done.length} photo${done.length === 1 ? "" : "s"}`}
      </button>
    </div>
  );
}
