# Powder & Hedgerow

A Napoleonic battle game in plain JavaScript and WebGL2. There is no build step and no dependency.
Open `index.html` directly, or serve the site. The scripts are classic scripts, so `file://` works.

| File | What it holds |
| --- | --- |
| `js/util.js` | maths, seeded noise, matrices |
| `js/voxel.js` | sparse voxel grid and greedy mesher |
| `js/models.js` | every uniform, pose, horse, gun and building, baked to meshes at load |
| `js/fields/*.js` | the six fields, placed by hand: ground, water, roads, buildings, hedges and walls, fields, objectives (`dev/MAPS.md`) |
| `js/map.js` | field loader and checks, the generator for the hidden fields, scenarios, palettes, terrain rules |
| `js/path.js` | route finding round houses, woods and walls |
| `js/render.js` | low-res pipeline: shadows, cel light, outline, grass, smoke, dither |
| `js/sim.js` | deterministic battle rules, with no drawing |
| `js/learned.js` | what the General has learnt through play and been promoted (none yet) |
| `js/ai.js` | the opposing general, using the same orders as the player |
| `js/replay.js` | records battles against the player, for replay and counting (`dev/LEARNING.md`) |
| `js/fx.js` | particles and procedural sound |
| `js/scene.js` | turns sim state into draw batches |
| `js/ui.js` | bitmap font, panels, arrows, minimap, input |
| `js/generals.js` | the Generals that can be chosen in Watch: the game's own and earlier versions (generated) |
| `js/debug.js` | debug views: map layers of the AI's inputs, render views, picture statistics |
| `js/main.js` | game loop and states |

The art rule for this project: terrain stays quiet and low in contrast, so that uniforms carry the
detail. Check any visual change at the default zoom, not close up. The outline pass darkens the ground behind a figure's edge, but lightens it into a thin rim
where the ground is already dark (mud, ploughland), since a dark outline vanishes there. Outlines are a darker, cooler shade of what lies behind rather than black, and inside a tree's
crown they all but vanish. Buildings and figures are lit over a narrow range, about two to one
from sunny top to shaded side, with the shade cooled, so the look stays pixel art rather than
raw voxels. Foliage is lit almost evenly (lit by facing, a voxel crown paints itself in
stripes). Leaves in front of troops are dithered away, so men in a wood can be seen.

Modes: play France or Britain, or Watch, where the computer commands both armies and the
camera follows the fighting (V toggles it). Right-drag draws an arrow, and several selected
units go abreast along it. Ctrl or Alt with right-drag draws a line for the units to stand on.
A march that ends a few paces short of a hedge or wall lines the battalion up along it, front
rank at the parapet. There are six fields. Each is laid out by hand in its own file under `js/fields/`: roads that join up and follow the ground, villages round their church at a crossing, farms round a walled yard with the barns facing in, rivers crossed only at bridges and fords. The loader checks a field as it builds it (`GameMap.validateField`, on every load with `?dev` and in the node scripts): every road joined, every building and objective reachable for foot, horse and guns from both sides, nothing overlapping, no building on a slope. At Saint-Aubert the British hold a crest with a sunken hedged lane along it, above the walled farm of Ferme du Roi. The inn of La Belle Etoile stands at a crossroads on the chaussée and the windmill on a spur. Kerval is Breton bocage: small closes inside hedge-banks, sunken lanes between them, and on the east Le Moulin Bas, a watermill on a brook crossed by a small bridge and two fords. The Plain of Morvaux has no village, farm or wood. The Open Fields of Varennes are a second plain, laid out the other way about: open-field strips of wheat and plough in the evening sun, a low swell for each army, and the crossroads in the shallow dip between them, with a spur on the east that joins the two crests. The Snow at Brecy is a winter field with snow still falling: a chapel in its walled yard, the hamlet of Brecy, and a bare knoll on the road between them under the British ridge. Its trees are bare and its hedges and walls carry the snow. At Vaudrey the road crosses the stream by a stone bridge of three arches, and the cart track from La Grange by a timber bridge on trestles, with a ford for horse and light troops on the east: troops on the march close in to pass between the parapets, a march over a bridge runs straight along it, and nobody steps off the side. A fifth field, The Stockade at Sainte-Barbe, is unfinished and left off the list: the British hold a star fort of palisades with a ditch, guns in its bastions and a blockhouse, and the French must carry it. Adding `?dev` to the end of the address lists it.

Cover: a hedge, wall or fence a few paces in front of a man, a wood or standing crop around him,
cuts the fire that reaches him (`Sim.pointCover`). A house held by a garrison gives most of all,
but only as many men as there are windows can fire from it. Skirmishers shift a pace or two to
put cover between themselves and the enemy, and kneel. A line halted behind a hedge, wall or
fence lines it file by file, bends and all, with the colonel behind the rear rank
(`Sim.conform`). A line halted among trees lets each man step behind the trunk beside him.

The unit cards run along the top: your army at the left, and in Watch mode the British at the
right. Each shows a bar for men left and one for morale. U or the Units button hides them.

Learning through play (`dev/LEARNING.md`): a league that measures the General against frozen
versions of himself and a portfolio of opponents, an evolutionary trainer for his decision
policy (`POLICY_SPEC` in `js/command.js`, one owner for every judgement he makes, shared by the
forecast and the army), a learned plan evaluator, a coordinated search over the guns, the horse
and the reserve, and replays of battles against a human (F9 saves the latest). Whatever a
trainer has promoted is in `js/learned.js`; nothing has been yet.

The general (`js/ai.js`) works at three levels. For the army, he weighs strength, objectives held,
the time left and which way the enemy is moving, and chooses to attack or hold: the side behind
on objectives must attack. On the attack he runs a main effort in phases. The guns gather on it
while the assault waits short of musket range, then the columns go in, then he exploits a break
or pulls back a beaten attack and tries elsewhere. Each battalion gets a role: assault, pin, hold,
flank guard or reserve, set by where it stands in the line (below) and by nothing else: the order
of battle is the one owner of a line battalion's task. Worn battalions are relieved,
and the Guard goes in at a crisis or the decisive moment. Once sent it has a place of its own
for that task: on the place it is to hold, or behind the centre of the attack and then on the
objective itself when the columns go. The staff's forecast is told the same order of battle, so
the plan the commander weighs is the plan his army would carry out. The staff tries each plan
against the enemy standing fast and against his counter-attack before preferring it, then
settles how much of the line goes with the best one (a neighbour more or fewer, drawn from the
west of the place or the east), and sits again at once when an enemy unit breaks or a place
changes hands. One cavalry regiment strikes beside the main
effort and the other shadows the enemy horse. His temper is drawn afresh each battle. In Watch
mode both generals' dispatches appear at the top right.

Both armies start in their order of battle: a first line with intervals, a second line in
column behind it, the guard in reserve, batteries before the intervals, light troops in front
and horse on the wings. Each regiment of horse keeps to its own wing through the battle: it waits there, watches the enemy horse opposite, and strikes from that side. Enter starts the battle from the title screen.

A line of foot keeps its front. It inclines to a place within a quarter turn of its facing,
takes a few paces to a flank by the flank, and steps back a short way with its face to the
enemy. Friendly units may pass through one another, but both fall into disorder while they do,
and the one on the move slows to half pace (`Sim.crowding`). Skirmishers pass freely, horse and
foot make the worst of it, and a battery with friends among its guns holds its fire. Units on
the march give way to one another. The unit card shows Disorder when the ranks are broken up.

Movement: a small turn is a wheel on the flank the line turns toward. A big one is a change of
front: the line breaks, each man takes the nearest place on the new front, and the ranks re-form
in a couple of seconds, briefly disordered. Units do not wait for every man to reach his exact
place. Horse rides long winding marches in column and forms line on arrival. Deployed guns
traverse where they stand, guns moved by hand turn to the way they go, and limber and team are
wheeled up or away rather than appearing at the trail. A column's head steers and the ranks behind follow its trail round a corner. Cavalry
charge at a walk, then trot, canter and a final gallop, and hit with the weight of their speed
and order. Horses that refuse a square split past its faces. Light cavalry may not answer the
recall and gallop on after fugitives. Routing men run from the enemy toward their own rear or
a friendly battalion, many throw down their muskets, some are caught and surrender, and the
unit rallies on its colours.

Marches: the general plans each march over a danger map of the enemy's fire, every battalion
and battery that could see and reach each patch of ground, charged by the time it takes to
cross, so columns use dead ground, roads and cover and horse rides round a line out of musket
range. Guns are weighed by time in their view, since a battery fires at its own rate wherever
its target stands.

Coordination: the columns go in together once most of the assault group stands at its start
line. The general names one target at the point of attack for every battalion and battery in
reach. A battalion with nothing to shoot at goes to fire into the flank of an enemy fighting its
neighbour. A lone battery gets a battalion as escort when enemy horse is about, and skirmishers
clear the front when the assault goes in.

Order of battle: each army deploys before it fights. It marches up in column and forms two lines
on its own side of the field, the first spread from flank to flank across the objectives and the
second behind its intervals, most of it behind the main effort, with the Guard as a third line.
The same battalions keep their places, and each takes its work from the ground in front of it:
those facing the main effort attack, those facing another enemy objective pin it, and those on our
own ground hold it. A new main effort bends the line forward at another place instead of sending
battalions across the field. The attack goes forward as one, its mark a few paces ahead of its
battalions, and a battalion that overlaps the end of the defence wheels in on its flank. A worn
battalion in the first line changes places with a fresh one from the second. The cavalry waits off
the end of the line and the guns keep clear of their own infantry's front. Each army has its own
drill (`DOCTRINE` in `js/ai.js`). The French attack in columns at deploying intervals with line
battalions between them (the ordre mixte), and a column goes in with the bayonet only against an
enemy already shaken, otherwise it deploys to fire. The British attack in line and hold back from
the crest, on the reverse slope out of the guns' view. While a map layer shows, each battalion's
place is drawn as an outline.

Choosing the generals: with Watch selected in the menu, a button for each army says which General
commands it, and a click steps back a version. The highest number is the game's own General.
The others are earlier versions kept whole in `js/generals.js` (v3: before the counter-attack and
the horse's stand-off. v2: one owner for each battalion and the wider search. v1: before that
rework), so two versions can be watched against each other.
They command under the present rules, and their file is fetched only when Watch is chosen. The choice is remembered. `dev/mkgenerals.py` builds the
file from commits of the game, and a version is added by adding its commit there.

Under trial (v4): the commander's counter-attack is carried out (the reserve and the supports
behind the place go in with the bayonet once the enemy has come on to it), and the horse rides
down a square it can reach before it is formed, or stands off a formed one to hold it in square
while the guns play on it.

Squares take time: 7 seconds to form from line, 4.5 from column and 9 for light troops in open
order (`Sim.squareTime`). Until it is formed a square is no square, and horse that arrives first
meets men changing formation. So a square has to be ordered while the horse is still some
eighty paces off, and the general orders his that early.

Drill: the French stand three deep and the British two. A line's first fire goes off from every
rank at once, the French front rank kneeling so the rear rank can fire over it, and after that the
ranks fire in turn. The front rank kneels in a square, and braces in a line that horse is riding
at. Formed troops on the march keep the battalion's step. When a man in the ranks falls, the man
behind him steps into his place, and the ranks are dressed afresh only once the gaps add up. A
battalion standing under cannon fire with nothing in musket range kneels in its ranks, and stands
again when infantry or horse come near. A battalion changing formation cannot fire and makes a
crowded mark, so the generals deploy out of musket range, and muskets and guns look for an enemy
caught re-forming. At a gun each man has his task through the round: running the gun up after the
recoil, sponging, fetching the cartridge from the limber, ramming, laying with the handspike, and
priming.

The drill ground: with `?dev` on the address the menu also lists a small bare field with two
equal little armies and eight minutes to nightfall, for trying things quickly. The dev tools
run their quick comparison there (`dev/quick.sh`).

Small cover: rocks, bushes and stooks are part of the field, not only of the picture. They stop
nobody. A skirmisher kneeling behind a rock takes half the fire, and one in a bush or behind a
stook is a little harder to hit. They do nothing for a formed line.

Hedges: a column on the march makes for a gate, a gap or the end of a hedge if one is near,
and files through it instead of climbing. The men of a line look a few paces along a hedge for
an easier place to cross, so the files near a gate use it and the rest climb where they are.
Men pushing through a hedge tread it down, and a hedge that a column or two lines have gone
through is left with trampled gaps that are easy going and give no cover. A unit is disordered
by how many of its men are climbing, so filing through a gate costs nothing.

Skirmishers: a halted screen looks for cover across its whole frontage and a few paces back,
weighs each spot against the enemy units that can hurt it most, and sends its men to the best
spots from which they can still see the enemy.

Damage: roundshot fells trees, a young apple tree more readily than an oak, and a felled tree lies
across the ground as an obstacle that gives some cover. Shot breaches walls, smashes fences,
overturns carts and scatters haystacks. Houses lose their roofs and then become burnt-out shells,
which shelter a garrison less. A rocket can set a roof alight, and the garrison of a burning house
soon has to leave it. Tall grass and standing corn bend away from the men walking through them and
spring back after.

Nerve: losses, a fallen colonel and lost colours weaken a unit, friends close by, a house and a
square steady it. A unit tests whether it breaks once a second while under fire and low on
nerve, not with every ball. A battalion losing a melee gives ground before it breaks, a rout
that can still rally counts as half lost, and fire is less deadly than before (`LETHAL` in
`js/sim.js`), so a firefight lasts long enough for units to be relieved.

Figures: a soldier's limbs have joints. The leg runs hip to knee to ankle and the arm shoulder to
elbow to hand, so in the step the leg coming forward bends at the knee and its foot leaves the
ground while the other stands straight under the man. Loading is the drill in five stages
(musket down, cartridge, the ramrod's strokes, musket up) and follows each man's own reload. A
man who knelt to fire loads on his knee and takes the kick there. A rider cuts from a horse that
keeps its gait. A man hit buckles at the knees and goes over with his limbs loose, his musket
falling beside him. The flash and smoke of a musket come from the height of its muzzle.

Regiments: a regiment with a dress of its own has it by name (`REGIMENT_KIT` in `js/models.js`).
The 84e and 105e de Ligne fight in greatcoats with covered shakos, the light infantry is in blue
throughout with green epaulettes, the 32nd has white facings, the 52nd and 71st the buff facings
and green plumes of light infantry, the 42nd and 79th are Highlanders in kilt and feather
bonnet, the 60th's riflemen have red facings, the 4th and 9th Cuirassiers are told by aurore and
yellow facings, and the 12th Light Dragoons wear yellow.

Within a battalion: the grenadier company stands on one flank and the light company on the other,
with their own plumes and epaulettes (French) or shoulder wings and tufts (British). The centre
companies all wear the regiment's pompon. The cloth varies from man to man as it did on
campaign: greatcoats in beige, grey and brown, trousers in white, buff and grey-brown. This
costs no extra models: plume, shoulder strap, trousers and greatcoat are baked in marker
colours and each man's company colours are looked up when he is drawn (`KITS`, `companyOf` in
`js/models.js`).

The gun drill is made to the gun's own measures. The rammer stands before the muzzle with his
staff along the bore, the loader puts the charge in at the muzzle, the men running the gun up
have their hands on the wheels, the handspike goes under the end of the trail, the gunner
kneels at the breech, and the firer turns in from beside the wheel with the linstock to the vent.

Look: zoomed well out, soldiers and horses are drawn from far versions three times coarser. At
the middle zooms (four to six pixels a pace) they are drawn from middle versions twice as coarse,
since a voxel of the full figure is smaller than a pixel there and its belts and lace flicker.
Buildings, walls, bridges and carts carry contact shading baked into their meshes: darker under
an eave, in a window recess and where a wall meets the ground. Saturation is set by material:
uniforms and colours strongest, what is built as painted, the fields and woods quiet.

Debug views. G cycles map layers painted on the ground, each showing something the generals
weigh: influence and the front line, fire danger, exposure to enemy view (dead ground), cover,
height advantage, going, the score for battery sites, and the cost the general puts on a march. Shift+G takes the other army's view.
While a layer shows, the plan of the general whose view is on is drawn over it, kept spare so
the field can still be read: each of his battalions carries its role letter (the key names
them), its place in the order of battle is outlined with a line to it if the battalion is not
there yet, horse and guns on the move get one line to where they are bound, and each objective
shows the strength each side has there and what is coming. Click a unit of either army for the
rest: the way it means to march, bend by bend, the place its role sends it to and what it fires
at. The general's plan and what he expects of it are in a panel at the bottom left. The ` key cycles render views (depth,
normals, object classes, light, shadow, height contours). `game.debug.report()` gives screen
coverage, brightness and figure contrast per object class, and `game.debug.field()` and
`game.debug.aiText()` give the battle and the plans as text.
Fire danger and march cost are the general's own numbers, the ones his marches are routed by, and
march cost is shown for the arm of the unit selected (foot, horse or guns). The layers also mark
trouble: a red cross where a march or a charge found no way through, a red ring on a unit that
has a march to make and has not moved for eight seconds, and an orange lozenge where two units
of one army are about to pass through each other. The key counts those of the army in view, and
`game.trouble.text()` lists them.
