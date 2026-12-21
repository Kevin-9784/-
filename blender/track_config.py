"""Per-circuit configuration for the track builder.

Distances (`s`) in elevation keys, grandstands and landmarks are measured in
metres along the *source* centreline (the TUMFTM racetrack-database CSV), from
its first point, in race direction. The builder rescales them if smoothing or
patching changes the lap length slightly.

Elevation keys are approximate real-world height differences (metres) relative
to the start/finish line, so Eau Rouge/Raidillon and the COTA Turn 1 hill feel
right without needing survey data.
"""

TRACKS = {
    "albert-park": dict(
        csv="Melbourne.csv",
        name="Albert Park",
        full_name="Albert Park Circuit",
        country="Australia",
        city="Melbourne",
        # The source data predates the 2022 re-profile: replace the old
        # Turn 9/10 chicane (source metres ~2440..2710) with the current
        # flat-out sweep.
        patch=dict(s0=2440.0, s1=2710.0, tangent_scale=0.9),
        start_s=0.0,
        elev=[(0, 0.0), (400, 0.4), (1000, 1.2), (1500, 1.8), (2000, 1.0),
              (2600, 0.3), (3200, -0.6), (3800, -0.3), (4400, 0.4), (4800, 0.2)],
        style=dict(
            corner_runoff="gravel", wall="concrete",
            straight_gap=5.0, corner_gap=16.0, inside_gap=6.0,
            grass_hue="lush", trees=dict(count=2600, types=[("broadleaf", 0.75), ("pine", 0.25)]),
            terrain_relief=3.0, kerb_colors=("red", "white"),
        ),
        pit_side="inside", pit_from=-380.0, pit_to=220.0,
        grandstands=[(150, "outside", 180), (420, "outside", 110), (1050, "outside", 120),
                     (4700, "outside", 110), (-200, "outside", 160)],
        landmarks=["lake", "skyline"],
        sky=dict(sun_elev=48, sun_azim=300, turbidity=3.0, fog=0.00022),
    ),
    "monza": dict(
        csv="Monza.csv",
        name="Monza",
        full_name="Autodromo Nazionale Monza",
        country="Italy",
        city="Monza",
        start_s=0.0,
        elev=[(0, 0.0), (950, -0.8), (1500, 1.5), (2200, 3.0), (2700, 4.5),
              (3000, 4.0), (3600, 1.5), (4000, -0.5), (4600, -2.5), (5200, -2.0),
              (5600, -0.8)],
        style=dict(
            corner_runoff="gravel", wall="armco",
            straight_gap=9.0, corner_gap=26.0, inside_gap=9.0,
            grass_hue="lush", trees=dict(count=7000, types=[("broadleaf", 0.85), ("pine", 0.15)]),
            terrain_relief=4.0, kerb_colors=("red", "white"),
        ),
        pit_side="inside", pit_from=-380.0, pit_to=260.0,
        grandstands=[(120, "outside", 220), (-150, "outside", 160), (980, "outside", 90),
                     (5250, "outside", 140), (3950, "outside", 90)],
        landmarks=["podium"],
        sky=dict(sun_elev=40, sun_azim=220, turbidity=4.5, fog=0.00028),
    ),
    "cota": dict(
        csv="Austin.csv",
        name="COTA",
        full_name="Circuit of the Americas",
        country="United States",
        city="Austin, Texas",
        start_s=230.0,
        elev=[(0, -3.0), (150, -2.0), (300, 2.0), (420, 12.0), (520, 24.0),
              (620, 30.0), (700, 26.0), (800, 15.0), (1000, 9.0), (1300, 6.0),
              (1600, 3.0), (2000, 2.0), (2300, 3.5), (2600, 5.0), (3000, 1.0),
              (3400, -4.0), (3700, -8.0), (4000, -7.0), (4400, -5.5), (4800, -4.5),
              (5100, -4.0), (5400, -3.5)],
        style=dict(
            corner_runoff="asphalt", wall="tyre",
            straight_gap=12.0, corner_gap=34.0, inside_gap=14.0,
            grass_hue="dry", trees=dict(count=900, types=[("oak", 0.8), ("broadleaf", 0.2)]),
            terrain_relief=6.0, kerb_colors=("red", "white"),
        ),
        pit_side="inside", pit_from=-330.0, pit_to=250.0,
        grandstands=[(400, "outside", 200), (640, "outside", 120), (3700, "outside", 110),
                     (4150, "outside", 160), (5300, "outside", 100)],
        landmarks=["tower"],
        sky=dict(sun_elev=55, sun_azim=200, turbidity=2.5, fog=0.00018),
    ),
    "spa": dict(
        csv="Spa.csv",
        name="Spa-Francorchamps",
        full_name="Circuit de Spa-Francorchamps",
        country="Belgium",
        city="Stavelot",
        start_s=0.0,
        elev=[(0, 0.0), (250, 1.5), (400, 3.0), (600, 0.0), (800, -8.0),
              (1000, -17.0), (1110, -22.0), (1200, -12.0), (1300, 4.0),
              (1500, 13.0), (1800, 23.0), (2100, 31.0), (2400, 37.0), (2600, 33.0),
              (2800, 23.0), (3000, 13.0), (3200, 5.0), (3500, -10.0), (3900, -27.0),
              (4200, -39.0), (4600, -50.0), (5000, -58.0), (5400, -53.0), (5800, -41.0),
              (6200, -25.0), (6600, -11.0), (6850, -4.0)],
        style=dict(
            corner_runoff="asphalt", wall="tyre",
            straight_gap=9.0, corner_gap=26.0, inside_gap=10.0,
            grass_hue="lush", trees=dict(count=9000, types=[("pine", 0.7), ("broadleaf", 0.3)]),
            terrain_relief=26.0, kerb_colors=("red", "white"),
        ),
        pit_side="inside", pit_from=-80.0, pit_to=300.0,
        grandstands=[(330, "outside", 120), (1150, "outside", 110), (6830, "outside", 120),
                     (-120, "outside", 150)],
        landmarks=["forest_hills"],
        sky=dict(sun_elev=35, sun_azim=250, turbidity=5.0, fog=0.00032),
    ),
}
