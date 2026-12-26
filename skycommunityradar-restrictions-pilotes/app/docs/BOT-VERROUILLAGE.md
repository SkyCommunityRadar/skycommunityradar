# Verrouiller une fréquence : ce qu'il faut ajouter au bot

Un contrôleur peut verrouiller sa fréquence depuis le site, par exemple pour une urgence. Le site le demande au bot, et le bot change les permissions du salon vocal.

**Rien ne change dans la liaison actuelle** : ouverture, fermeture, adresse et secret restent les mêmes. Il y a une seule demande en plus. Tant que le bot n'est pas mis à jour, le bouton du site affiche « Le bot Discord ne sait pas encore verrouiller un salon » et rien d'autre ne bouge.

## Ce que le site envoie

```
POST /api/frequencies/<id>/lock
Authorization: Bearer <BOT_API_SECRET>
X-Bot-Secret: <BOT_API_SECRET>

{ "locked": true, "by_user_id": "123456789012345678" }
```

- `<id>` : l'identifiant que le bot a donné à l'ouverture, le même que pour `/close`.
- `locked` : `true` pour verrouiller, `false` pour déverrouiller.
- `by_user_id` : l'identifiant Discord du contrôleur. Le site a déjà vérifié que c'est sa fréquence.

## Ce que le bot doit répondre

| Cas | Code | Réponse |
|---|---|---|
| Le salon a bien changé | 200 | `{"ok": true, "locked": true}` (la valeur demandée) |
| Fréquence ou salon introuvable | 404 | `{"error": "introuvable"}` |
| Mauvais secret | 401 | `{"error": "unauthorized"}` |
| Discord a refusé | 500 | `{"error": "…"}` |

Le site attend 15 secondes au maximum. Il affiche « verrouillée » seulement si le bot a confirmé.

## Ce que fait le verrouillage

Une seule permission change, « Se connecter », et seulement pour les rôles **Pilote** et **ATC** :

| | Se connecter |
|---|---|
| Fréquence verrouillée | non (croix rouge) |
| Fréquence déverrouillée | oui (vert) |

- « Parler » ne change pas : ceux qui sont déjà dans le salon y restent et continuent à parler.
- Toutes les autres permissions du salon restent comme elles sont.
- Le bot n'ajoute jamais un membre dans les permissions du salon, même pas le contrôleur.
- Quand la fréquence est fermée, le salon est supprimé comme d'habitude. La suivante s'ouvre déverrouillée.

## Le code à ajouter (Python, discord.py et Flask)

Le bot doit avoir les permissions « Gérer les salons » et « Gérer les rôles ». Les lignes marquées `À ADAPTER` dépendent du code du bot : reprenez ce que fait déjà la route `/api/frequencies/<id>/close`.

```python
import asyncio

import discord
from flask import jsonify, request

ROLES_VERROU = (ROLE_PILOTE_ID, ROLE_ATC_ID)  # À ADAPTER : identifiants des rôles Pilote et ATC


async def changer_verrou(salon, verrouiller):
    """« Se connecter » en non (True) ou en oui (False), pour les rôles Pilote et ATC."""
    droits = dict(salon.overwrites)
    for role_id in ROLES_VERROU:
        role = salon.guild.get_role(role_id)
        if role is None:
            raise LookupError(f"rôle {role_id} introuvable")
        regle = droits.get(role) or discord.PermissionOverwrite()
        regle.update(connect=not verrouiller)
        droits[role] = regle
    raison = "Fréquence verrouillée depuis SkyRadar" if verrouiller else "Fréquence déverrouillée depuis SkyRadar"
    await salon.edit(overwrites=droits, reason=raison)


@app.route("/api/frequencies/<int:freq_id>/lock", methods=["POST"])
def verrouiller_frequence(freq_id):
    if not secret_valide(request):                        # À ADAPTER : la même vérification que /close
        return jsonify(error="unauthorized"), 401
    donnees = request.get_json(silent=True) or {}
    verrouiller = donnees.get("locked")
    if not isinstance(verrouiller, bool):
        return jsonify(error="locked doit être true ou false"), 422
    frequence = trouver_frequence(freq_id)                # À ADAPTER : comme dans /close
    salon = bot.get_channel(int(frequence["voice_channel_id"])) if frequence else None  # À ADAPTER : nom du champ
    if salon is None:
        return jsonify(error="introuvable"), 404
    try:
        asyncio.run_coroutine_threadsafe(
            changer_verrou(salon, verrouiller), bot.loop
        ).result(timeout=12)
    except Exception as e:
        return jsonify(error=type(e).__name__), 500
    return jsonify(ok=True, locked=verrouiller)
```

## Vérifier

1. Ouvrir une fréquence sur le site : le salon se crée comme d'habitude.
2. Sur le site, cliquer sur « Verrouiller » : dans les paramètres du salon, « Se connecter » est en rouge pour Pilote et ATC, le reste n'a pas bougé. Ceux qui sont déjà dedans peuvent toujours parler.
3. Un membre qui n'a que le rôle Pilote ou ATC ne peut plus entrer.
4. Cliquer sur « Déverrouiller » : « Se connecter » repasse en vert et tout le monde peut de nouveau entrer.
5. Verrouiller, puis fermer la fréquence : le salon disparaît comme d'habitude.
