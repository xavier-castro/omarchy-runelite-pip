package com.runelitepip.companion;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import javax.inject.Inject;
import net.runelite.api.Actor;
import net.runelite.api.ChatMessageType;
import net.runelite.api.Client;
import net.runelite.api.GameState;
import net.runelite.api.Item;
import net.runelite.api.ItemContainer;
import net.runelite.api.NPC;
import net.runelite.api.NPCComposition;
import net.runelite.api.Player;
import net.runelite.api.Skill;
import net.runelite.api.events.AnimationChanged;
import net.runelite.api.events.ChatMessage;
import net.runelite.api.events.GameStateChanged;
import net.runelite.api.events.GameTick;
import net.runelite.api.events.HitsplatApplied;
import net.runelite.api.events.ItemContainerChanged;
import net.runelite.client.eventbus.Subscribe;
import net.runelite.client.plugins.Plugin;
import net.runelite.client.plugins.PluginDescriptor;
import net.runelite.client.util.Text;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@PluginDescriptor(
	name = "PiP Companion",
	description = "Writes farming, combat, idle and Nightmare Zone status to a private local file for the RuneLite PiP status pill",
	tags = {"pip", "status", "idle", "nmz", "farming"}
)
public class PipCompanionPlugin extends Plugin
{
	private static final Logger log = LoggerFactory.getLogger(PipCompanionPlugin.class);

	private static final int[] NMZ_MAP_REGION = {9033};
	private static final int ABSORPTION_VARBIT = 3956;
	private static final int INVENTORY = 93;
	private static final int BANK = 95;

	@Inject
	private Client client;

	private final StatusTracker tracker = new StatusTracker();
	private final AtomicReference<String> pendingJson = new AtomicReference<>();
	private ExecutorService writer;
	private Path statusFile;
	private boolean wasInNmz;
	private FarmingActivity animationActivity;
	private int currentAnimation = -1;
	private int pendingAnimation = -1;
	private Item[] previousInventory;
	private int previousFarmingXp;
	private boolean bankChanged;

	@Override
	protected void startUp()
	{
		String runtimeDir = System.getenv("XDG_RUNTIME_DIR");
		if (runtimeDir == null || !Paths.get(runtimeDir).isAbsolute())
		{
			log.warn("XDG_RUNTIME_DIR is not set; PiP Companion will not write status");
			return;
		}
		statusFile = Paths.get(runtimeDir, "runelite-pip-" + ProcessHandle.current().pid() + ".json");
		writer = Executors.newSingleThreadExecutor(r ->
		{
			Thread thread = new Thread(r, "pip-companion-writer");
			thread.setDaemon(true);
			return thread;
		});
	}

	@Override
	protected void shutDown() throws InterruptedException
	{
		reset();
		if (writer == null)
		{
			return;
		}
		removeStatus();
		writer.shutdown();
		writer.awaitTermination(1, TimeUnit.SECONDS);
		writer = null;
	}

	@Subscribe
	public void onGameStateChanged(GameStateChanged event)
	{
		GameState state = event.getGameState();
		if (state != GameState.LOGGED_IN && state != GameState.LOADING)
		{
			reset();
			removeStatus();
		}
	}

	private void reset()
	{
		tracker.reset();
		wasInNmz = false;
		animationActivity = null;
		currentAnimation = -1;
		pendingAnimation = -1;
		previousInventory = null;
		bankChanged = false;
	}

	@Subscribe
	public void onAnimationChanged(AnimationChanged event)
	{
		Actor actor = event.getActor();
		if (actor != null && actor == client.getLocalPlayer() && client.getGameState() == GameState.LOGGED_IN
			&& actor.getAnimation() != -1)
		{
			pendingAnimation = actor.getAnimation();
		}
	}

	@Subscribe
	public void onItemContainerChanged(ItemContainerChanged event)
	{
		if (event.getContainerId() == BANK)
		{
			bankChanged = true;
		}
	}

	@Subscribe
	public void onHitsplatApplied(HitsplatApplied event)
	{
		if (event.getActor() == client.getLocalPlayer() || event.getHitsplat().isMine())
		{
			tracker.markCombat(client.getTickCount());
		}
	}

	@Subscribe
	public void onChatMessage(ChatMessage event)
	{
		ChatMessageType type = event.getType();
		if ((type == ChatMessageType.GAMEMESSAGE || type == ChatMessageType.SPAM) && inNmz())
		{
			tracker.onGameMessage(Text.removeTags(event.getMessage()), System.currentTimeMillis());
		}
	}

	@Subscribe
	public void onGameTick(GameTick event)
	{
		Player local = client.getLocalPlayer();
		if (writer == null || local == null || client.getGameState() != GameState.LOGGED_IN)
		{
			return;
		}

		int tick = client.getTickCount();
		if (isFightingBack(local))
		{
			tracker.markCombat(tick);
		}

		boolean nmz = inNmz();
		if (wasInNmz && !nmz)
		{
			tracker.leftNmz();
		}
		wasInNmz = nmz;

		boolean combat = tracker.inCombat(tick);
		int idleTicks = Math.min(client.getKeyboardIdleTicks(), client.getMouseIdleTicks());
		long nowMs = System.currentTimeMillis();
		ItemContainer inventory = client.getItemContainer(INVENTORY);
		Item[] items = inventory == null ? null : inventory.getItems();
		int animation = pendingAnimation == -1 ? local.getAnimation() : pendingAnimation;
		FarmingActivity activity = farmingActivity(items, animation, combat);
		pendingAnimation = -1;
		tracker.onTick(nowMs, combat || animation != -1 || local.getInteracting() != null, idleTicks, activity);
		String json = tracker.toJson(
			nowMs,
			client.getBoostedSkillLevel(Skill.HITPOINTS), client.getRealSkillLevel(Skill.HITPOINTS),
			client.getBoostedSkillLevel(Skill.PRAYER), client.getRealSkillLevel(Skill.PRAYER),
			combat,
			idleTicks,
			client.getIdleTimeout(),
			nmz,
			nmz ? client.getVarbitValue(ABSORPTION_VARBIT) : null,
			nmz && items != null ? StatusTracker.doses(Arrays.stream(items).mapToInt(Item::getId).toArray()) : null);
		writeStatus(json);
	}

	private FarmingActivity farmingActivity(Item[] items, int animation, boolean combat)
	{
		int xp = client.getSkillExperience(Skill.FARMING);
		FarmingActivity activity = bankChanged || combat ? null
			: FarmingActivity.fromInventory(previousInventory, items, xp > previousFarmingXp);
		previousInventory = items;
		previousFarmingXp = xp;
		bankChanged = false;
		if (activity == null && !combat)
		{
			activity = pendingAnimation == -1 && animation == currentAnimation
				? animationActivity : FarmingActivity.fromAnimation(animation);
		}
		currentAnimation = animation;
		animationActivity = animation == -1 ? null : activity;
		return activity;
	}

	private boolean inNmz()
	{
		Player local = client.getLocalPlayer();
		return local != null
			&& local.getWorldLocation().getPlane() > 0
			&& Arrays.equals(client.getTopLevelWorldView().getMapRegions(), NMZ_MAP_REGION);
	}

	private static boolean isFightingBack(Player local)
	{
		Actor target = local.getInteracting();
		if (!(target instanceof NPC) || target.getInteracting() != local)
		{
			return false;
		}
		NPCComposition composition = ((NPC) target).getTransformedComposition();
		return composition != null && Arrays.asList(composition.getActions()).contains("Attack");
	}

	private void writeStatus(String json)
	{
		if (pendingJson.getAndSet(json) == null)
		{
			writer.execute(this::flushStatus);
		}
	}

	private void removeStatus()
	{
		if (writer == null)
		{
			return;
		}
		Path target = statusFile;
		pendingJson.set(null);
		writer.execute(() ->
		{
			try
			{
				Files.deleteIfExists(target);
			}
			catch (IOException e)
			{
				log.debug("Unable to remove PiP status file", e);
			}
		});
	}

	private void flushStatus()
	{
		String json = pendingJson.getAndSet(null);
		if (json == null)
		{
			return;
		}
		Path target = statusFile;
		Path temp = target.resolveSibling(target.getFileName() + ".tmp");
		try
		{
			Files.deleteIfExists(temp);
			Files.createFile(temp, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
			Files.write(temp, json.getBytes(StandardCharsets.UTF_8));
			Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
		}
		catch (IOException e)
		{
			log.debug("Unable to write PiP status file", e);
		}
	}
}
