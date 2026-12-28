package com.runelitepip.companion;

import java.lang.reflect.Field;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import net.runelite.api.Actor;
import net.runelite.api.ChatMessageType;
import net.runelite.api.Client;
import net.runelite.api.GameState;
import net.runelite.api.Hitsplat;
import net.runelite.api.Item;
import net.runelite.api.ItemContainer;
import net.runelite.api.NPC;
import net.runelite.api.NPCComposition;
import net.runelite.api.Player;
import net.runelite.api.Skill;
import net.runelite.api.WorldView;
import net.runelite.api.coords.WorldPoint;
import net.runelite.api.events.ChatMessage;
import net.runelite.api.events.GameStateChanged;
import net.runelite.api.events.GameTick;
import net.runelite.api.events.HitsplatApplied;

public class PipCompanionPluginTest
{
	private static final int DAMAGE_ME = 16;
	private static final int DAMAGE_OTHER = 17;
	private static final String LOBBY = "{\"version\":1,\"tickTs\":T,\"hp\":72,\"hpMax\":99,\"prayer\":34,\"prayerMax\":74,\"combat\":false,\"idleMs\":2000,\"logoutMs\":298000,\"nmz\":false,\"absorption\":null,\"doses\":null,\"surgeAt\":null,\"idleSince\":null,\"active\":false}";

	private static final String ACTIVE_LOBBY = LOBBY.replace("\"active\":false", "\"active\":true");

	private static final List<String> failures = new ArrayList<>();

	private int tick;
	private GameState gameState = GameState.LOGGED_IN;
	private int plane;
	private int[] regions = {12850};
	private int keyboardIdle = 100;
	private int mouseIdle = 400;
	private int absorption = 640;
	private Item[] inventory = {};
	private Actor playerTarget;
	private int animation = -1;

	private final Player player = proxy(Player.class, (name, args) ->
	{
		switch (name)
		{
			case "getWorldLocation":
				return new WorldPoint(2600, 3115, plane);
			case "getInteracting":
				return playerTarget;
			case "getAnimation":
				return animation;
			default:
				return null;
		}
	});

	private final Client client = proxy(Client.class, (name, args) ->
	{
		switch (name)
		{
			case "getLocalPlayer":
				return player;
			case "getBoostedSkillLevel":
				return args[0] == Skill.HITPOINTS ? 72 : 34;
			case "getRealSkillLevel":
				return args[0] == Skill.HITPOINTS ? 99 : 74;
			case "getTickCount":
				return tick;
			case "getGameState":
				return gameState;
			case "getTopLevelWorldView":
				return proxy(WorldView.class, (n, a) -> "getMapRegions".equals(n) ? regions : null);
			case "getKeyboardIdleTicks":
				return keyboardIdle;
			case "getMouseIdleTicks":
				return mouseIdle;
			case "getIdleTimeout":
				return 15000;
			case "getVarbitValue":
				return (int) args[0] == 3956 ? absorption : 0;
			case "getItemContainer":
				return (int) args[0] == 93 ? proxy(ItemContainer.class, (n, a) -> "getItems".equals(n) ? inventory : null) : null;
			default:
				return null;
		}
	});

	private final PipCompanionPlugin plugin = new PipCompanionPlugin();
	private final Path statusFile = Paths.get(System.getenv("XDG_RUNTIME_DIR"), "runelite-pip-" + ProcessHandle.current().pid() + ".json");

	public static void main(String[] args) throws Exception
	{
		new PipCompanionPluginTest().writesIdleStatusOutsideNmzAsPrivateFile();
		new PipCompanionPluginTest().reportsNmzAbsorptionDosesAndSurgeUntilLeaving();
		new PipCompanionPluginTest().hitsplatsSuppressLogoutCountdownForEightTicks();
		new PipCompanionPluginTest().onlyMutualAttackableNpcCountsAsCombat();
		new PipCompanionPluginTest().removesFileOnLogoutAndShutdownButNotLoading();
		new PipCompanionPluginTest().loginAloneIsNotActiveAndLogoutClearsActivity();
		new PipCompanionPluginTest().standingIdleWithoutActivityNeverMarksIdle();
		new PipCompanionPluginTest().stoppedAnimationMarksIdleAfterActivityTicks();
		new PipCompanionPluginTest().endedCombatMarksIdleAfterActivityTicks();
		new PipCompanionPluginTest().resumedActivityOrInputClearsIdle();
		dosesCountEachAbsorptionPotionAndClampToFullInventory();

		if (!failures.isEmpty())
		{
			failures.forEach(f -> System.err.println("FAIL " + f));
			System.exit(1);
		}
		System.out.println("All companion tests passed");
	}

	private void writesIdleStatusOutsideNmzAsPrivateFile() throws Exception
	{
		start();
		tick();
		check("idle lobby json", LOBBY, json());
		check("file mode", "rw-------", PosixFilePermissions.toString(Files.getPosixFilePermissions(statusFile)));
		check("no temp left", false, Files.exists(statusFile.resolveSibling(statusFile.getFileName() + ".tmp")));
		plugin.shutDown();
	}

	private void reportsNmzAbsorptionDosesAndSurgeUntilLeaving() throws Exception
	{
		start();
		plane = 3;
		regions = new int[]{9033};
		inventory = new Item[]{new Item(11734, 1), new Item(11737, 1), new Item(11735, 1), new Item(995, 100)};
		tick();
		check("nmz without surge", "\"nmz\":true,\"absorption\":640,\"doses\":8,\"surgeAt\":null,\"idleSince\":null,\"active\":false}", tail());

		long before = System.currentTimeMillis();
		plugin.onChatMessage(new ChatMessage(null, ChatMessageType.SPAM, "", "<col=ef1020>A power-up has spawned:</col> <col=ff0000>Power surge</col>", null, 0));
		plugin.onChatMessage(new ChatMessage(null, ChatMessageType.PUBLICCHAT, "", "A power-up has spawned: Power surge", null, 0));
		tick();
		long surgeAt = Long.parseLong(json().replaceAll(".*\"surgeAt\":(\\d+),.*", "$1"));
		check("surge timestamp recorded", true, surgeAt >= before && surgeAt <= System.currentTimeMillis());

		plane = 0;
		tick();
		check("left nmz", "\"nmz\":false,\"absorption\":null,\"doses\":null,\"surgeAt\":null,\"idleSince\":null,\"active\":false}", tail());
		plane = 3;
		tick();
		check("surge cleared after leaving", "\"nmz\":true,\"absorption\":640,\"doses\":8,\"surgeAt\":null,\"idleSince\":null,\"active\":false}", tail());
		plugin.shutDown();
	}

	private void hitsplatsSuppressLogoutCountdownForEightTicks() throws Exception
	{
		start();
		HitsplatApplied others = new HitsplatApplied();
		others.setActor(proxy(NPC.class, (n, a) -> null));
		others.setHitsplat(hitsplat(DAMAGE_OTHER));
		plugin.onHitsplatApplied(others);
		tick();
		check("another player's hitsplat is not combat", LOBBY, json());

		HitsplatApplied onMe = new HitsplatApplied();
		onMe.setActor(player);
		onMe.setHitsplat(hitsplat(DAMAGE_OTHER));
		plugin.onHitsplatApplied(onMe);
		tick();
		check("hit on me is combat", "\"combat\":true,\"idleMs\":2000,\"logoutMs\":null", middle());

		HitsplatApplied mine = new HitsplatApplied();
		mine.setActor(proxy(NPC.class, (n, a) -> null));
		mine.setHitsplat(hitsplat(DAMAGE_ME));
		plugin.onHitsplatApplied(mine);
		for (int i = 0; i < 8; i++)
		{
			tick();
		}
		check("still combat eight ticks after my hit", "\"combat\":true,\"idleMs\":2000,\"logoutMs\":null", middle());
		tick();
		check("combat expires but activity carries over", ACTIVE_LOBBY, json());
		plugin.shutDown();
	}

	private void onlyMutualAttackableNpcCountsAsCombat() throws Exception
	{
		start();
		playerTarget = npc(new String[]{"Talk-to", null, "Trade"}, player);
		tick();
		check("talking to npc is activity, not combat", ACTIVE_LOBBY, json());

		playerTarget = npc(new String[]{null, "Attack", null}, null);
		tick();
		check("attacking npc that ignores me is not combat yet", ACTIVE_LOBBY, json());

		playerTarget = npc(new String[]{null, "Attack", null}, player);
		tick();
		check("mutual attackable npc is combat", "\"combat\":true,\"idleMs\":2000,\"logoutMs\":null", middle());
		plugin.shutDown();
	}

	private void removesFileOnLogoutAndShutdownButNotLoading() throws Exception
	{
		start();
		tick();
		gameState(GameState.LOADING);
		check("loading keeps file", true, Files.exists(statusFile));
		gameState(GameState.LOGIN_SCREEN);
		check("logout removes file", false, Files.exists(statusFile));

		gameState = GameState.LOGGED_IN;
		tick();
		check("relogin writes file", true, Files.exists(statusFile));
		plugin.shutDown();
		check("shutdown removes file", false, Files.exists(statusFile));
	}

	private void loginAloneIsNotActiveAndLogoutClearsActivity() throws Exception
	{
		start();
		tick();
		check("login alone is not active", "false", active());
		animation = 879;
		tick();
		check("animation after login is active", "true", active());
		gameState(GameState.LOGIN_SCREEN);
		gameState = GameState.LOGGED_IN;
		animation = -1;
		tick();
		check("activity does not survive logout", "false", active());
		plugin.shutDown();
	}

	private void standingIdleWithoutActivityNeverMarksIdle() throws Exception
	{
		start();
		for (int i = 0; i < 20; i++)
		{
			tick();
		}
		check("standing idle keeps idleSince null", "null", idleSince());
		check("standing idle is not active", "false", active());
		plugin.shutDown();
	}

	private void stoppedAnimationMarksIdleAfterActivityTicks() throws Exception
	{
		start();
		animation = 879;
		tick();
		check("animating is not idle", "null", idleSince());
		check("animating is active", "true", active());
		animation = -1;
		for (int i = 1; i < StatusTracker.ACTIVITY_IDLE_TICKS; i++)
		{
			tick();
		}
		check("short animation gap is not idle", "null", idleSince());
		check("short animation gap stays active", "true", active());
		long before = System.currentTimeMillis();
		tick();
		long idleSince = Long.parseLong(idleSince());
		check("stopped animation marks idle", true, idleSince >= before && idleSince <= System.currentTimeMillis());
		check("idle is not active", "false", active());
		tick();
		check("idleSince stays at the first idle tick", idleSince, Long.parseLong(idleSince()));
		plugin.shutDown();
	}

	private void endedCombatMarksIdleAfterActivityTicks() throws Exception
	{
		start();
		HitsplatApplied onMe = new HitsplatApplied();
		onMe.setActor(player);
		onMe.setHitsplat(hitsplat(DAMAGE_OTHER));
		plugin.onHitsplatApplied(onMe);
		for (int i = 0; i < StatusTracker.COMBAT_TICKS; i++)
		{
			tick();
		}
		check("combat is not idle", "null", idleSince());
		check("combat is active", "true", active());
		for (int i = 1; i < StatusTracker.ACTIVITY_IDLE_TICKS; i++)
		{
			tick();
		}
		check("just after combat is not idle yet", "null", idleSince());
		tick();
		check("ended combat marks idle", true, !"null".equals(idleSince()));
		check("idle after combat is not active", "false", active());
		plugin.shutDown();
	}

	private void resumedActivityOrInputClearsIdle() throws Exception
	{
		start();
		becomeIdle();
		animation = 879;
		tick();
		check("resumed animation clears idle", "null", idleSince());
		check("resumed animation is active", "true", active());

		becomeIdle();
		keyboardIdle = 0;
		tick();
		check("keyboard input clears idle", "null", idleSince());
		check("input without activity is not active", "false", active());
		for (int i = 0; i < StatusTracker.ACTIVITY_IDLE_TICKS; i++)
		{
			keyboardIdle++;
			tick();
		}
		check("idle stays clear after input until activity resumes", "null", idleSince());
		check("activity stays unconfirmed after input until it resumes", "false", active());
		plugin.shutDown();
	}

	private void becomeIdle() throws Exception
	{
		animation = 879;
		tick();
		animation = -1;
		for (int i = 0; i < StatusTracker.ACTIVITY_IDLE_TICKS; i++)
		{
			tick();
		}
		check("activity then stillness is idle", true, !"null".equals(idleSince()));
	}

	private static void dosesCountEachAbsorptionPotionAndClampToFullInventory()
	{
		check("doses", 10, StatusTracker.doses(new int[]{11734, 11735, 11736, 11737, -1}));
		int[] full = new int[30];
		java.util.Arrays.fill(full, 11734);
		check("doses clamp", 112, StatusTracker.doses(full));
	}

	private void start() throws Exception
	{
		Field field = PipCompanionPlugin.class.getDeclaredField("client");
		field.setAccessible(true);
		field.set(plugin, client);
		plugin.startUp();
	}

	private void tick() throws Exception
	{
		tick++;
		plugin.onGameTick(new GameTick());
		drainWriter();
	}

	private void gameState(GameState state) throws Exception
	{
		gameState = state;
		GameStateChanged event = new GameStateChanged();
		event.setGameState(state);
		plugin.onGameStateChanged(event);
		drainWriter();
	}

	private void drainWriter() throws Exception
	{
		Field field = PipCompanionPlugin.class.getDeclaredField("writer");
		field.setAccessible(true);
		((ExecutorService) field.get(plugin)).submit(() -> { }).get();
	}

	private String json() throws Exception
	{
		return new String(Files.readAllBytes(statusFile), StandardCharsets.UTF_8).replaceAll("\"tickTs\":\\d+", "\"tickTs\":T");
	}

	private String idleSince() throws Exception
	{
		return json().replaceAll(".*\"idleSince\":(\\w+),.*", "$1");
	}

	private String active() throws Exception
	{
		return json().replaceAll(".*\"active\":(\\w+)}", "$1");
	}

	private String tail() throws Exception
	{
		String json = json();
		return json.substring(json.indexOf("\"nmz\""));
	}

	private String middle() throws Exception
	{
		String json = json();
		return json.substring(json.indexOf("\"combat\""), json.indexOf(",\"nmz\""));
	}

	private NPC npc(String[] actions, Actor target)
	{
		NPCComposition composition = proxy(NPCComposition.class, (n, a) -> "getActions".equals(n) ? actions : null);
		return proxy(NPC.class, (n, a) ->
		{
			switch (n)
			{
				case "getTransformedComposition":
					return composition;
				case "getInteracting":
					return target;
				default:
					return null;
			}
		});
	}

	private static Hitsplat hitsplat(int type)
	{
		return new Hitsplat()
		{
			public int getHitsplatType()
			{
				return type;
			}

			public int getAmount()
			{
				return 1;
			}

			public int getDisappearsOnGameCycle()
			{
				return 0;
			}
		};
	}

	private static void check(String name, Object expected, Object actual)
	{
		if (!expected.equals(actual))
		{
			failures.add(name + ": expected <" + expected + "> but was <" + actual + ">");
		}
	}

	private interface Handler
	{
		Object handle(String method, Object[] args);
	}

	@SuppressWarnings("unchecked")
	private static <T> T proxy(Class<T> type, Handler handler)
	{
		return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type}, (self, method, args) ->
		{
			if (method.getName().equals("equals"))
			{
				return self == args[0];
			}
			if (method.getName().equals("hashCode"))
			{
				return System.identityHashCode(self);
			}
			return handler.handle(method.getName(), args);
		});
	}
}
