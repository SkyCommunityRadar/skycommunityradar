import { type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { euros } from "@/components/Euros";
import { apiGet } from "@/lib/api";
import { tr } from "@/lib/i18n";
import { usePageTitle } from "@/lib/pageTitle";

type Seller = Partial<Record<"name" | "status" | "siren" | "address" | "email" | "phone" | "vat" | "host" | "mediator", string>>;
const WHO = [["name", "Vendeur et responsable du site"], ["status", "Statut"], ["siren", "Immatriculation"], ["address", "Adresse"], ["email", "E-mail"], ["phone", "Téléphone"], ["vat", "TVA"], ["host", "Hébergeur"], ["mediator", "Médiateur de la consommation"]] as const;

const SITE = [["name", "Site tenu par"], ["email", "E-mail"], ["host", "Hébergeur"]] as const; // nothing sold: all that is public

function S({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-[color:var(--sc-accent-soft)]">{n}. {title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-foreground/90">{children}</div>
    </section>
  );
}

/** Terms of sale and legal notice, public. While nothing is sold in euros: only who keeps the site and its host. When a rule changes here, change TERMS in backend/lib/premium.py: each order keeps the version it was made under. */
export default function Terms() {
  usePageTitle();
  const q = useQuery<{ seller: Seller | null; site: Seller; cap: number; version: string }>({ queryKey: ["terms"], queryFn: () => apiGet("/shop/terms"), retry: 1 });
  const s = q.data?.seller;
  return (
    <div className="min-h-dvh bg-[color:var(--sc-deep)] px-4 pb-10 pt-[calc(2.5rem+var(--sc-safe-top))]" data-testid="terms-page">
      <article className="mx-auto max-w-2xl space-y-7">
        <header className="space-y-2">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">{tr("← SkyRadar")}</Link>
          <h1 className="text-2xl font-bold tracking-tight">{s ? tr("Conditions de vente et mentions légales") : tr("Mentions légales")}</h1>
          {s && <p className="text-sm text-muted-foreground">{tr("Pour les achats en euros de la boutique de SkyRadar. Version du {0}.", [q.data!.version])}</p>}
        </header>

        {!s && (q.data ? (
          <div className="space-y-3 text-sm leading-relaxed" data-testid="terms-site">
            <p>{tr("SkyRadar est tenu par des bénévoles, à titre non professionnel. Rien n'y est vendu en euros.")}</p>
            <dl className="divide-y divide-border/60 rounded-xl border border-border bg-card px-4 text-sm" data-testid="terms-notice">
              {SITE.map(([k, l]) => q.data!.site[k] && <div key={k} className="grid grid-cols-1 gap-x-4 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt className="text-muted-foreground">{tr(l)}</dt><dd className="break-words font-medium">{q.data!.site[k]}</dd></div>)}
            </dl>
          </div>
        ) : <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{q.isError ? tr("Cette page ne s'affiche pas pour le moment. Réessayez dans un instant.") : tr("Chargement…")}</p>)}

        {s && <>
        <S n={1} title={tr("Qui vend ?")}>
            <dl className="divide-y divide-border/60 rounded-xl border border-border bg-card px-4 text-sm" data-testid="terms-seller">
              {WHO.map(([k, l]) => s[k] && <div key={k} className="grid grid-cols-1 gap-x-4 py-2.5 sm:grid-cols-[13rem_minmax(0,1fr)]"><dt className="text-muted-foreground">{tr(l)}</dt><dd className="break-words font-medium">{s[k]}</dd></div>)}
            </dl>
        </S>

        <S n={2} title={tr("Ce qui est vendu")}>
          <p>{tr("Des contenus numériques, utilisables uniquement sur SkyRadar : des collections de décoration pour votre profil, et des packs de crédits pour vous ou pour la compagnie virtuelle que vous dirigez.")}</p>
          <p>{tr("Ces achats sont facultatifs. Ils ne donnent aucun avantage sur le radar, aucun niveau, aucune place au classement. Ce que contient chaque achat est affiché avant de payer, et vous pouvez essayer chaque collection sur votre profil.")}</p>
          <p>{tr("Les crédits sont fictifs : ils n'ont pas de valeur en dehors du site, n'expirent pas, ne se revendent pas et ne s'échangent pas contre de l'argent. Une partie des articles demande aussi un niveau, indiqué dans la boutique.")}</p>
        </S>

        <S n={3} title={tr("Prix et paiement")}>
          <p>{tr("Les prix sont en euros, toutes taxes comprises, sans frais en plus et sans abonnement. Le prix qui compte est celui affiché au moment de la commande.")}</p>
          <p>{tr("Le paiement se fait en une fois sur la page sécurisée de Stripe. SkyRadar ne reçoit jamais votre numéro de carte.")}{q.data && ` ${tr("Chaque membre peut dépenser au plus {0} sur 30 jours.", [euros(q.data.cap)])}`}</p>
        </S>

        <S n={4} title={tr("Commande et livraison")}>
          <p>{tr("Vous choisissez un article, vous vérifiez le prix, vous acceptez ces conditions, puis vous cliquez sur « Commander avec obligation de paiement ». Vous pouvez encore tout annuler sur la page de Stripe.")}</p>
          <p>{tr("Votre achat arrive sur votre compte dès que le paiement est confirmé, en général en quelques secondes. Une confirmation vous est envoyée en message privé Discord, et chaque achat reste visible dans la boutique, sous « Mes achats en euros ».")}</p>
        </S>

        <S n={5} title={tr("Changer d'avis et être remboursé")}>
          <p><b>{tr("Packs de crédits : 14 jours.")}</b>{" "}{tr("C'est votre droit légal de rétractation, sans donner de raison et sans frais. Il existe tant que les crédits du pack sont encore là : en demandant à les recevoir tout de suite, vous acceptez de le perdre dès que vous les dépensez, même en partie. Dans la boutique, sous « Mes achats en euros », cliquez sur « Renoncer au contrat ici », puis sur « Confirmer la rétractation ».")}</p>
          <p><b>{tr("Collections : 24 heures.")}</b>{" "}{tr("Une collection est un contenu numérique livré tout de suite. En cochant la case avant de payer, vous demandez cette livraison immédiate et vous renoncez au délai légal de 14 jours (article L. 221-28 du Code de la consommation). SkyRadar vous rembourse quand même si vous changez d'avis dans les 24 heures qui suivent le paiement, même si vous l'avez portée : « Me faire rembourser », puis « Confirmer le remboursement ».")}</p>
          <p>{tr("Vous pouvez aussi l'écrire au vendeur, par e-mail ou par courrier, dans ces mêmes délais. Le remboursement est total. Il part vers le moyen de paiement utilisé, au plus tard 14 jours après votre demande, et l'achat quitte votre compte.")}</p>
          <details className="rounded-xl border border-border bg-card p-4"><summary className="cursor-pointer font-medium">{tr("Modèle de lettre pour renoncer à un achat")}</summary>
            <p className="mt-2 text-muted-foreground">{tr("« À l'attention du vendeur (nom, adresse et e-mail ci-dessus) : je vous notifie ma rétractation du contrat portant sur l'achat suivant : … Commandé le : … Numéro de commande : … Nom et pseudo Discord : … Adresse : … Date et signature (sur papier uniquement). »")}</p></details>
        </S>

        <S n={6} title={tr("Si vous avez moins de 18 ans")}>
          <p>{tr("Vous devez avoir l'accord d'un parent avant d'acheter. Un parent qui n'était pas d'accord peut écrire au vendeur avec le numéro de commande : l'achat est annulé et remboursé.")}</p>
        </S>

        <S n={7} title={tr("Garanties")}>
          <p>{tr("La garantie légale de conformité s'applique pendant 2 ans après la livraison (articles L. 224-25-12 et suivants du Code de la consommation). Si un achat n'arrive pas, s'affiche mal ou ne correspond pas à sa description, le vendeur le remet en état gratuitement et sans retard. Si ce n'est pas possible, vous avez droit à une baisse de prix ou au remboursement.")}</p>
          <p>{tr("Vous n'avez pas à prouver depuis quand le défaut existe s'il apparaît dans l'année qui suit la livraison. Vous gardez aussi la garantie des vices cachés (articles 1641 à 1649 du Code civil), pendant 2 ans après la découverte du défaut.")}</p>
        </S>

        <S n={8} title={tr("Durée et fin")}>
          <p>{tr("Votre achat est à vous tant que le site existe. Si vous supprimez votre compte puis revenez avec le même compte Discord, vos collections et vos packs vous sont rendus. Si le site devait fermer, vous seriez prévenu au moins 30 jours avant, et les achats encore dans leur délai de remboursement seraient remboursés.")}</p>
          <p>{tr("Un accès suspendu pour non-respect du règlement ne supprime pas vos droits sur vos achats, ni vos garanties.")}</p>
        </S>

        <S n={9} title={tr("Une question, un problème ?")}>
          <p>{tr("Écrivez d'abord au vendeur, dont l'e-mail est en haut de cette page. Sans solution, vous pouvez saisir gratuitement le médiateur de la consommation indiqué en haut de cette page, dans l'année qui suit votre réclamation écrite.")}</p>
          <p>{tr("Ces conditions suivent le droit français. Si vous vivez dans un autre pays de l'Union européenne, vous gardez les protections de votre pays.")}</p>
        </S>

        <S n={10} title={tr("Vos données")}>
          <p>{tr("Pour chaque achat, le site garde l'article, le prix, la date et votre compte Discord. La loi demande de garder ces pièces comptables 10 ans, même si vous supprimez votre compte.")}{" "}<Link to="/confidentialite" className="text-[color:var(--sc-accent-soft)] underline">{tr("Confidentialité et données personnelles")}</Link></p>
        </S>
        </>}

        <p className="border-t border-border pt-4 text-xs text-muted-foreground">{tr("SkyRadar n'est affilié ni à Microsoft, ni à Navigraph / SimBrief, ni à Discord. En cas de différence entre les langues, la version française compte.")}</p>
      </article>
    </div>
  );
}
