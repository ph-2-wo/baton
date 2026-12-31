import { Drawer } from "@base-ui/react/drawer";
import { AppWindow, ChevronDown, ExternalLink, Globe } from "lucide-react";
import { useState, type ReactNode } from "react";
import { saveAppOpenWay, savedAppOpenWay, type AppOpenWay } from "./appOpening";
import { BottomSheet } from "./BottomSheet";
import { Chosen } from "./Chosen";
import {
  appLinkOf,
  type AppLinkSpec,
  type AppLinkTarget,
} from "./sessionOrigin";
import { LANG, useText } from "./text";
import { useHold } from "./useHold";
import { useWide } from "./wide";

const newTabProps = (newTab: boolean) =>
  newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};

function WayLink({
  target,
  sessionId,
  icon,
  label,
  on,
  onPress,
}: {
  target: AppLinkTarget;
  sessionId: string;
  icon: ReactNode;
  label: string;
  on: boolean;
  onPress: () => void;
}) {
  const t = useText();
  return (
    <a
      className={on ? "opt on" : "opt"}
      href={target.href(sessionId)}
      {...newTabProps(target.newTab)}
      lang={LANG}
      onClick={onPress}
    >
      {icon}
      <span>{label}</span>
      <Chosen on={on} label={t("appLink.chosen")} />
    </a>
  );
}

function AppOpenWays({
  sessionId,
  link,
  desktop,
  way,
  choose,
}: {
  sessionId: string;
  link: AppLinkSpec;
  desktop: AppLinkTarget;
  way: AppOpenWay;
  choose: (way: AppOpenWay) => void;
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  useHold("app-link", open);
  const press = (w: AppOpenWay) => () => {
    choose(w);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        className="ways"
        aria-label={t("appLink.ways")}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        <ChevronDown strokeWidth={1.8} aria-hidden="true" />
      </button>
      <BottomSheet
        open={open}
        label={t("appLink.sheet")}
        onClose={() => {
          setOpen(false);
        }}
      >
        <Drawer.Title className="wtitle" lang={LANG}>
          {t("appLink.sheet")}
        </Drawer.Title>
        <div className="fopts">
          <WayLink
            target={desktop}
            sessionId={sessionId}
            icon={<AppWindow strokeWidth={1.8} aria-hidden="true" />}
            label={t("appLink.desktop")}
            on={way === "desktop"}
            onPress={press("desktop")}
          />
          <WayLink
            target={link}
            sessionId={sessionId}
            icon={<Globe strokeWidth={1.8} aria-hidden="true" />}
            label={t("appLink.web")}
            on={way === "web"}
            onPress={press("web")}
          />
        </div>
      </BottomSheet>
    </>
  );
}

export function AppLink({
  sessionId,
  agent,
  place,
}: {
  sessionId: string;
  agent: string | null;
  place: string | null;
}) {
  const t = useText();
  const wide = useWide();
  const [way, setWay] = useState(savedAppOpenWay);
  const link = appLinkOf(agent, place);
  if (link === undefined) {
    return null;
  }
  const { desktop } = link;
  const target = way === "desktop" && desktop ? desktop : link;
  return (
    <span className="applink">
      <a
        href={target.href(sessionId)}
        {...newTabProps(target.newTab)}
        aria-label={t(target.label)}
      >
        <ExternalLink strokeWidth={1.8} aria-hidden="true" />
      </a>
      {wide && desktop && (
        <AppOpenWays
          sessionId={sessionId}
          link={link}
          desktop={desktop}
          way={way}
          choose={(w) => {
            saveAppOpenWay(w);
            setWay(w);
          }}
        />
      )}
    </span>
  );
}
