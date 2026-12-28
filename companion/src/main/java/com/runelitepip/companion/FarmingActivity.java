package com.runelitepip.companion;

import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;
import net.runelite.api.Item;

enum FarmingActivity
{
	PLANT_SEEDS("plantSeeds"),
	POT_SEEDS("potSeeds"),
	WATER_SEEDLINGS("waterSeedlings"),
	PLANT_SAPLINGS("plantSaplings"),
	RAKE("rake"),
	COMPOST("compost"),
	HARVEST("harvest"),
	FILL_POTS("fillPots"),
	CURE_PLANTS("curePlants"),
	WATER_PLANTS("waterPlants");

	final String key;

	FarmingActivity(String key)
	{
		this.key = key;
	}

	// RuneLite's runtime jar omits gameval.AnimationID and gameval.ItemID.
	private static final Map<Integer, FarmingActivity> BY_ANIMATION = Map.ofEntries(
		Map.entry(2291, PLANT_SEEDS), Map.entry(10721, PLANT_SEEDS),
		Map.entry(2273, RAKE),
		Map.entry(2283, COMPOST), Map.entry(8197, COMPOST),
		Map.entry(2280, HARVEST), Map.entry(2281, HARVEST),
		Map.entry(2282, HARVEST), Map.entry(2292, HARVEST),
		Map.entry(2287, FILL_POTS),
		Map.entry(2288, CURE_PLANTS),
		Map.entry(2293, WATER_PLANTS));

	static FarmingActivity fromAnimation(int id)
	{
		return BY_ANIMATION.get(id);
	}

	private static final class Tree
	{
		final int seed;
		final int seedling;
		final int wateredSeedling;
		final int sapling;

		Tree(int seed, int seedling, int wateredSeedling, int sapling)
		{
			this.seed = seed;
			this.seedling = seedling;
			this.wateredSeedling = wateredSeedling;
			this.sapling = sapling;
		}
	}

	private static final int FILLED_POT = 5354;
	private static final Tree[] TREES = {
		new Tree(5312, 5358, 5364, 5370), new Tree(5313, 5359, 5365, 5371),
		new Tree(5314, 5360, 5366, 5372), new Tree(5315, 5361, 5367, 5373),
		new Tree(5316, 5362, 5368, 5374), new Tree(5317, 5363, 5369, 5375),
		new Tree(5283, 5480, 5488, 5496), new Tree(5284, 5481, 5489, 5497),
		new Tree(5285, 5482, 5490, 5498), new Tree(5286, 5483, 5491, 5499),
		new Tree(5287, 5484, 5492, 5500), new Tree(5288, 5485, 5493, 5501),
		new Tree(5289, 5486, 5494, 5502), new Tree(5290, 5487, 5495, 5503),
		new Tree(21486, 21469, 21473, 21477), new Tree(21488, 21471, 21475, 21480),
		new Tree(22869, 22848, 22852, 22856), new Tree(22871, 22850, 22854, 22859),
		new Tree(22877, 22862, 22864, 22866), new Tree(23661, 23655, 23657, 23659),
		new Tree(31547, 31490, 31496, 31502), new Tree(31549, 31492, 31498, 31505),
		new Tree(31551, 31494, 31500, 31508)
	};

	static FarmingActivity fromInventory(Item[] before, Item[] after, boolean farmingXp)
	{
		if (before == null || after == null || Arrays.equals(before, after))
		{
			return null;
		}
		Map<Integer, Integer> delta = new HashMap<>();
		for (Item item : before)
		{
			delta.merge(item.getId(), -item.getQuantity(), Integer::sum);
		}
		for (Item item : after)
		{
			delta.merge(item.getId(), item.getQuantity(), Integer::sum);
		}
		for (Tree tree : TREES)
		{
			if (farmingXp && delta.getOrDefault(tree.sapling, 0) < 0)
			{
				return PLANT_SAPLINGS;
			}
			int seedlings = delta.getOrDefault(tree.seedling, 0);
			if (seedlings < 0 && delta.getOrDefault(tree.wateredSeedling, 0) > 0)
			{
				return WATER_SEEDLINGS;
			}
			if (seedlings > 0 && delta.getOrDefault(FILLED_POT, 0) < 0 && delta.getOrDefault(tree.seed, 0) < 0)
			{
				return POT_SEEDS;
			}
		}
		return null;
	}
}
