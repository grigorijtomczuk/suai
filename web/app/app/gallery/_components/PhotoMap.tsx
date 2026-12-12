"use client";

import { memo, useEffect, useRef, useState } from "react";
import type { QuestDTO } from "@/app/lib/contracts";
import styles from "./PhotoMap.module.css";

type Point = [number, number];
type Placemark = { events: {
  add: (event: "click", listener: () => void) => void;
  remove: (event: "click", listener: () => void) => void;
} };
type MapInstance = {
  container: { fitToViewport: () => void };
  geoObjects: { add: (mark: Placemark) => void };
  destroy: () => void;
};
type YMaps = {
  ready: (done: () => void, fail: () => void) => void;
  Map: new (container: HTMLElement, state: {
    center: Point; zoom: number; controls: string[];
  }, options: { suppressMapOpenBlock: boolean }) => MapInstance;
  Placemark: new (point: Point, properties: {
    hintContent: string;
  }, options: { openBalloonOnClick: boolean }) => Placemark;
};

const key = process.env.NEXT_PUBLIC_YANDEX_MAPS_API_KEY?.trim();
let apiPromise: Promise<YMaps> | undefined;

function loadApi(apiKey: string): Promise<YMaps> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YMaps>((resolve, reject) => {
    const script = document.createElement("script");
    const url = new URL("https://api-maps.yandex.ru/2.1/");
    url.search = new URLSearchParams({ apikey: apiKey, lang: "ru_RU" }).toString();
    script.src = url.href;
    script.async = true;
    let finished = false;
    const timer = window.setTimeout(fail, 15000);

    function finish() {
      if (finished) return false;
      finished = true;
      window.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      return true;
    }

    function fail() {
      if (!finish()) return;
      script.remove();
      reject(new Error("Не удалось загрузить карту"));
    }

    script.onerror = fail;
    script.onload = () => {
      const { ymaps } = window as Window & { ymaps?: YMaps };
      if (!ymaps) return fail();
      try {
        ymaps.ready(() => { if (finish()) resolve(ymaps); }, fail);
      } catch {
        fail();
      }
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    apiPromise = undefined;
    throw error;
  });
  return apiPromise;
}

type MapProps = {
  quests: QuestDTO[];
  onSelect: (slug: string) => void;
};

function PhotoMap({ quests, onSelect }: MapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [status, setStatus] = useState(key ? "loading" : "unavailable");

  useEffect(() => {
    const element = container.current;
    if (!key || !element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "160px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = container.current;
    if (!key || !element || !nearViewport || quests.length === 0) return;
    let active = true;
    let map: MapInstance | undefined;
    let resize: ResizeObserver | undefined;
    const removeListeners: (() => void)[] = [];

    function destroy() {
      resize?.disconnect();
      removeListeners.splice(0).forEach((remove) => remove());
      map?.destroy();
      map = undefined;
    }

    loadApi(key).then((api) => {
      if (!active) return;
      map = new api.Map(element, {
        center: [59.942, 30.334],
        zoom: 13,
        controls: ["zoomControl"],
      }, { suppressMapOpenBlock: true });

      resize = new ResizeObserver(() => map?.container.fitToViewport());
      resize.observe(element);

      for (const quest of quests) {
        const mark = new api.Placemark(
          [quest.latitude, quest.longitude],
          { hintContent: quest.title },
          { openBalloonOnClick: false },
        );
        const select = () => onSelect(quest.slug);
        mark.events.add("click", select);
        removeListeners.push(() => mark.events.remove("click", select));
        map.geoObjects.add(mark);
      }
      setStatus("ready");
    }).catch(() => {
      if (!active) return;
      destroy();
      setStatus("error");
    });

    return () => {
      active = false;
      destroy();
    };
  }, [quests, onSelect, nearViewport]);

  return (
    <div className={styles.frame} aria-busy={nearViewport && status === "loading"}>
      {key && status !== "error" && (
        <div ref={container} className={styles.map} role="group" aria-label="Расположение квестов на карте" />
      )}
      {status !== "ready" && (
        <p className={styles.message} role="status">
          {status === "loading"
            ? "Загружаем карту…"
            : "Карта недоступна. Адреса есть в карточках квестов."}
        </p>
      )}
    </div>
  );
}

// Изменение isFavorite не требует пересоздавать карту и сбрасывать её масштаб.
export default memo(PhotoMap, (before, after) =>
  before.onSelect === after.onSelect &&
  before.quests.length === after.quests.length &&
  before.quests.every((quest, index) => {
    const next = after.quests[index];
    return quest.slug === next.slug && quest.title === next.title &&
      quest.latitude === next.latitude && quest.longitude === next.longitude;
  })
);
