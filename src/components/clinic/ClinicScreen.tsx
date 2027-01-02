import { PanelLeft } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { readMe } from "@/app/me";
import { setPermissions, useCan } from "@/app/permissions";
import { useHoldScreen, useScreenRefresh } from "@/app/screen";
import { Accounts } from "@/components/admin/Accounts";
import { Activity } from "@/components/admin/Activity";
import { Centres } from "@/components/admin/Centres";
import { Handovers, WhyNoPatients } from "@/components/admin/Handover";
import { PartsOn } from "@/components/admin/PartsOn";
import { Roles } from "@/components/admin/Roles";
import { Team } from "@/components/admin/Team";
import { WindowScreen } from "@/components/chrome/WindowScreen";
import { Problem } from "@/components/modules/parts";
import { useTabs, useWhenSeen, type Tab } from "@/components/modules/tabs";
import { useRowMenu } from "@/components/modules/use-row-menu";
import { TabStrip } from "@/components/modules/TabStrip";
import { Sure } from "@/components/ui/Sure";
import { Select } from "@/components/ui/Select";
import type { Me } from "@/domain/accounts";
import type { ClinicCentre } from "@/domain/clinic";
import { PERMISSION, type PermissionKey } from "@/domain/permissions";
import { clinicReach } from "@/server/clinic.functions";
import { Accesses } from "./Accesses";
import { AppointmentPage } from "./AppointmentPage";
import { Appointments } from "./Appointments";
import { Care, CarePage, RecordPage } from "./Care";
import { Catalogs } from "./Catalogs";
import { Emergency, EmergencyPage } from "./Emergency";
import { EmergencyQuality } from "./EmergencyQuality";
import { Menu } from "./Menu";
import { Empty } from "./parts";
import { Nursing, NursingPage } from "./Nursing";
import { Overview } from "./Overview";
import { NewPatient } from "./PatientForm";
import { PatientPage } from "./PatientPage";
import { Patients } from "./Patients";
import { Reasons } from "./Reasons";
import { Studies } from "./Studies";
import { Connections } from "./Connections";
import { Duplicates } from "./Duplicates";
import { TriageTimes } from "./TriageTimes";
import { Received } from "./Received";
import {
  INSTALLATION,
  lookOf,
  NEW_PATIENT,
  placeOf,
  sectionsFor,
  type MenuKey,
  type SectionId,
} from "./sections";

type Centre = ClinicCentre & { keys: readonly PermissionKey[] };
const FOLDED = "grafiatris-clinic-menu";
const readFolded = (): boolean => {
  try {
    return localStorage.getItem(FOLDED) === "0";
  } catch {
    return false;
  }
};

/** Which tab was in sight, as the tabs are kept: without the name of anybody. */
const SHOWN = "grafiatris-clinic-shown:";
const readShown = (userId: string): string | undefined => {
  try {
    return sessionStorage.getItem(SHOWN + userId) ?? undefined;
  } catch {
    return undefined;
  }
};

/**
 * All there is, in one tree and its tabs, a centre at a time (docs/DESIGN.md). Whoever runs the
 * installation is in no centre: they have their part of the tree and nothing of a patient.
 */
export function ClinicScreen({ me: { id: userId, admin } }: { me: Me }) {
  /** Not in the address: those stay written in the browser and on the way. */
  const [wanted, setWanted] = useState(() => readShown(userId));
  /** On a narrow window the menu is over the rest, and only when it is asked for. */
  const [over, setOver] = useState(false);
  const [folded, setFolded] = useState(readFolded);
  const [centres, setCentres] = useState<Centre[] | null>(admin ? [] : null);
  const [orgId, setOrgId] = useState("");
  const [error, setError] = useState("");
  /** What was changed or asked again: every list reads itself. */
  const [seen, setSeen] = useState(0);
  /** Only what was asked again: opening a patient is written down, and is not done for nothing. */
  const [asked, setAsked] = useState(0);
  const changed = useCallback(() => {
    setSeen((count) => count + 1);
  }, []);
  useScreenRefresh(() => {
    changed();
    setAsked((count) => count + 1);
  });

  useEffect(() => {
    if (admin) return;
    let on = true;
    void clinicReach({ data: {} })
      .catch(() => null)
      .then((answer) => {
        if (!on) return;
        setError(answer?.ok ? "" : (answer?.error ?? "No se pudo completar."));
        if (!answer?.ok) {
          // They may have nothing here any more: then the frame says so, instead of the tree.
          if (answer) void readMe();
          return;
        }
        setCentres(answer.centres);
        setOrgId((had) =>
          answer.centres.some((one) => one.id === had) ? had : (answer.centres[0]?.id ?? ""),
        );
      });
    return () => {
      on = false;
    };
  }, [admin, asked]);

  // What is drawn is what they do in this centre, and not in another.
  const keys = centres?.find((one) => one.id === orgId)?.keys;
  useEffect(() => setPermissions(keys ?? []), [keys]);
  const can = (key: MenuKey) => (key === INSTALLATION ? admin : keys?.includes(key) === true);
  const sections = sectionsFor(can);
  const first = sections[0];

  if (!centres || (!orgId && !admin) || !first)
    return (
      <WindowScreen>
        <div className="p-4">
          <Problem>{error ? t(error) : ""}</Problem>
          {error ? null : !centres ? (
            <p className="text-sm text-muted">{t("Cargando…")}</p>
          ) : (
            <Empty text={t("No tienes nada que ver en ningún centro.")} />
          )}
        </div>
      </WindowScreen>
    );
  const fold = () => {
    setFolded(!folded);
    try {
      localStorage.setItem(FOLDED, folded ? "1" : "0");
    } catch {
      // It stays for as long as the window.
    }
  };
  return (
    <Workspace
      store={`grafiatris-clinic-tabs:${userId}`}
      active={wanted ?? first}
      onShow={(place) => {
        setOver(false);
        setWanted(place);
        try {
          sessionStorage.setItem(SHOWN + userId, place);
        } catch {
          // It stays for as long as the window.
        }
      }}
      sections={sections}
      centres={centres}
      orgId={orgId}
      seen={seen}
      asked={asked}
      onChanged={changed}
      notice={admin ? null : <Handovers seen={seen} />}
      menu={{ over, folded, onOver: () => setOver(!over), onFold: fold }}
      side={(section, onPick, onLeave) => (
        <>
          {centres.length > 1 ? (
            <Select
              label={t("Centro")}
              value={orgId}
              // Its sections begin again: what is being written in them is not lost for nothing.
              onChange={(id) => onLeave(() => setOrgId(id))}
              className="m-2 text-sm"
            >
              {centres.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name}
                </option>
              ))}
            </Select>
          ) : centres[0] ? (
            <p className="truncate border-b border-line px-3 py-2 text-sm font-medium">
              {centres[0].name}
            </p>
          ) : null}
          <div className="min-h-0 flex-1">
            <Menu section={section} can={can} onPick={onPick} />
          </div>
          {can(PERMISSION.centreStaff) && !can(PERMISSION.clinicPatients) ? (
            <WhyNoPatients className="min-h-11 shrink-0 border-t border-line px-3 text-left text-sm text-muted hover:text-fg" />
          ) : null}
        </>
      )}
    />
  );
}

/** What every tab is given. */
export type InTab = {
  orgId: string;
  centres: ClinicCentre[];
  /** Whether it is the one in sight. */
  active: boolean;
  seen: number;
  asked: number;
  onOpen: (place: string) => void;
  /** It is now something else: what was being made in it is made. */
  onSwap: (place: string) => void;
  onChanged: () => void;
  /** Opens the form of a new patient in its tab; `then` is given who was made, and none forgets. */
  onRegister: (then: ((id: string) => void) | null) => void;
  onTell: (change: Omit<Tab, "key">) => void;
};

function Workspace({
  store,
  active,
  onShow,
  sections,
  centres,
  orgId,
  seen,
  asked,
  onChanged,
  notice,
  menu,
  side,
}: {
  store: string;
  active: string;
  onShow: (place: string) => void;
  sections: SectionId[];
  centres: ClinicCentre[];
  orgId: string;
  seen: number;
  asked: number;
  onChanged: () => void;
  /** Over the tabs, of whatever centre it is. */
  notice: ReactNode;
  menu: { over: boolean; folded: boolean; onOver: () => void; onFold: () => void };
  side: (
    section: SectionId | null,
    onPick: (id: SectionId, keep: boolean) => void,
    onLeave: (go: () => void) => void,
  ) => ReactNode;
}) {
  const tabs = useTabs(store, active, onShow);
  /** Which tab waits for the new patient, and what it does with them. */
  const awaiting = useRef<{ from: string; then: (id: string) => void } | null>(null);
  const register = useCallback((from: string, then: ((id: string) => void) | null) => {
    if (then) awaiting.current = { from, then };
    else if (awaiting.current?.from === from) awaiting.current = null;
  }, []);
  /** Back to whoever asked for them; if nobody waits any more, their record. */
  const registered = (id?: string) => {
    const waits = awaiting.current;
    awaiting.current = null;
    if (id) onChanged();
    tabs.swap(NEW_PATIENT, waits?.from ?? id ?? sections[0]!);
    if (id) waits?.then(id);
  };
  /** What is done once it is sure that what is not saved is lost. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  useHoldScreen(
    tabs.list.some((one) => one.dirty),
    (close) => setLeaving(() => close),
  );
  const leave = (go: () => void) =>
    tabs.list.some((one) => one.dirty && ["section", "new-patient"].includes(placeOf(one.key).kind))
      ? setLeaving(() => go)
      : go();
  /** Those that were in sight once: the rest are not read until they are. */
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set([active]));
  if (!opened.has(active)) setOpened(new Set([...opened, active]));
  const place = placeOf(active);
  const toggle = (narrow: boolean) => (
    <button
      type="button"
      aria-label={t("Menú")}
      title={t("Menú")}
      aria-expanded={narrow ? menu.over : !menu.folded}
      onClick={narrow ? menu.onOver : menu.onFold}
      className={`size-11 shrink-0 place-items-center text-muted hover:text-fg ${narrow ? "grid @3xl:hidden" : "hidden @3xl:grid"}`}
    >
      <PanelLeft aria-hidden="true" className="size-4" />
    </button>
  );
  return (
    <WindowScreen>
      {notice}
      <div className="flex shrink-0 items-end border-b border-line bg-surface">
        {toggle(true)}
        {toggle(false)}
        <TabStrip tabs={tabs} active={active} lookOf={lookOf} />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside
          data-ui="clinic-menu"
          className={`min-h-0 flex-col border-line bg-surface @3xl:w-72 @3xl:shrink-0 @3xl:border-r ${menu.over ? "flex flex-1 @3xl:flex-none" : "hidden"} ${menu.folded ? "@3xl:hidden" : "@3xl:flex"}`}
        >
          {side(place.kind === "section" ? place.id : null, tabs.open, leave)}
        </aside>
        <div className={`min-h-0 min-w-0 flex-1 @3xl:block ${menu.over ? "hidden" : ""}`}>
          {tabs.list.map(({ key }) =>
            opened.has(key) ? (
              <TabBody
                key={key}
                place={key}
                sections={sections}
                active={key === active}
                orgId={orgId}
                centres={centres}
                seen={seen}
                asked={asked}
                onOpen={tabs.open}
                onSwap={(to) => tabs.swap(key, to)}
                onChanged={onChanged}
                onRegister={(then) => {
                  register(key, then);
                  if (then) tabs.open(NEW_PATIENT);
                }}
                onRegistered={registered}
                tell={tabs.tell}
              />
            ) : null,
          )}
        </div>
      </div>
      {leaving ? (
        <Sure
          title={t("¿Salir sin guardar?")}
          text={t("Se pierden los cambios que no has guardado.")}
          action={t("Salir sin guardar")}
          onClose={() => setLeaving(null)}
          onYes={async () => {
            setLeaving(null);
            leaving();
          }}
        />
      ) : null}
    </WindowScreen>
  );
}

function TabBody({
  place: key,
  sections,
  tell,
  onRegistered,
  ...rest
}: Omit<InTab, "onTell"> & {
  place: string;
  sections: SectionId[];
  /** Who was made, or nobody. */
  onRegistered: (id?: string) => void;
  tell: (key: string, change: Omit<Tab, "key">) => void;
}) {
  const onTell = useCallback((change: Omit<Tab, "key">) => tell(key, change), [tell, key]);
  const menu = useRowMenu();
  const enrols = useCan(PERMISSION.clinicEnrol);
  const supervises = useCan(PERMISSION.clinicSupervise);
  const inside: InTab = {
    ...rest,
    seen: useWhenSeen(rest.seen, rest.active),
    asked: useWhenSeen(rest.asked, rest.active),
    onTell,
  };
  const place = placeOf(key);
  const draw = () => {
    if (place.kind === "new-patient")
      return enrols ? (
        <NewPatient
          key={rest.orgId}
          orgId={rest.orgId}
          onBack={() => onRegistered()}
          onSaved={onRegistered}
          onTell={onTell}
        />
      ) : (
        <Empty text={t("No tienes permiso para verlo.")} />
      );
    if (place.kind === "accesses")
      return supervises ? (
        <Accesses id={place.id} {...inside} />
      ) : (
        <Empty text={t("No tienes permiso para verlo.")} />
      );
    if (place.kind === "patient") return <PatientPage id={place.id} {...inside} />;
    if (place.kind === "person") return <PatientPage id={place.id} person {...inside} />;
    if (place.kind === "appointment") return <AppointmentPage id={place.id} {...inside} />;
    if (place.kind === "nursing")
      return sections.includes("nursing") ? (
        <NursingPage id={place.id} {...inside} />
      ) : (
        <Empty text={t("No tienes permiso para verlo.")} />
      );
    if (place.kind === "emergency")
      return sections.includes("emergency") ? (
        <EmergencyPage id={place.id} {...inside} />
      ) : (
        <Empty text={t("No tienes permiso para verlo.")} />
      );
    if (place.kind === "care" || place.kind === "record")
      return !sections.includes("care") ? (
        <Empty text={t("No tienes permiso para verlo.")} />
      ) : place.kind === "care" ? (
        <CarePage id={place.id} {...inside} />
      ) : (
        <RecordPage id={place.id} {...inside} />
      );
    if (!sections.includes(place.id)) return <Empty text={t("No tienes permiso para verlo.")} />;
    if (place.id === "accounts") return <Accounts {...inside} />;
    if (place.id === "centres") return <Centres {...inside} />;
    if (place.id === "parts") return <PartsOn {...inside} />;
    if (place.id === "activity") return <Activity all {...inside} />;
    if (place.id === "team") return <Team key={rest.orgId} {...inside} />;
    if (place.id === "roles") return <Roles key={rest.orgId} {...inside} />;
    if (place.id === "centre-activity") return <Activity key={rest.orgId} {...inside} />;
    if (place.id === "catalogs") return <Catalogs key={rest.orgId} {...inside} />;
    if (place.id === "appointments") return <Appointments key={rest.orgId} {...inside} />;
    if (place.id === "nursing") return <Nursing key={rest.orgId} {...inside} />;
    if (place.id === "care") return <Care key={rest.orgId} {...inside} />;
    if (place.id === "emergency") return <Emergency key={rest.orgId} {...inside} />;
    if (place.id === "triage") return <TriageTimes key={rest.orgId} {...inside} />;
    if (place.id === "overview") return <Overview key={rest.orgId} {...inside} />;
    if (place.id === "quality") return <EmergencyQuality key={rest.orgId} {...inside} />;
    if (place.id === "reasons") return <Reasons key={rest.orgId} {...inside} />;
    if (place.id === "studies") return <Studies key={rest.orgId} {...inside} />;
    if (place.id === "duplicates") return <Duplicates key={rest.orgId} {...inside} />;
    if (place.id === "received") return <Received key={rest.orgId} {...inside} />;
    if (place.id === "connections") return <Connections key={rest.orgId} {...inside} />;
    if (place.id === "persons") return <Patients key={rest.orgId} people {...inside} />;
    // Another centre is another list, from its start.
    return <Patients key={rest.orgId} {...inside} />;
  };
  return (
    <div
      data-ui="module-tab"
      onContextMenu={menu.onContextMenu}
      className={`h-full ${rest.active ? "" : "hidden"}`}
    >
      {draw()}
      {menu.element}
    </div>
  );
}
