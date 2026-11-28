"""One explicit ten-category vocabulary for model training and the matchup UI.

A recorded jump shot does not establish catch-and-shoot. Overlapping labels use
Alley oop > Step back > Turnaround > Fadeaway > Floating > Pullup > finish type.
Unknown labels fail rather than silently becoming jump shots.
"""
ACTION_GROUPING_VERSION = 1
ACTION_CATEGORIES = (
    'jump shot', 'pullup', 'fadeaway', 'layup', 'dunk',
    'turnaround', 'alley oop', 'hook', 'floating', 'step back',
)
ACTION_LABELS = {category: category.capitalize() for category in ACTION_CATEGORIES}
RAW_ACTION_GROUPS = {
    'jump shot': ('jump shot', 'jump bank shot', 'running jump shot'),
    'pullup': ('pullup jump shot', 'running pull-up jump shot'),
    'fadeaway': ('fadeaway bank shot', 'fadeaway jump shot'),
    'layup': ('cutting finger roll layup shot', 'cutting layup shot', 'driving finger roll layup shot',
              'driving layup shot', 'driving reverse layup shot', 'finger roll layup shot',
              'layup shot', 'putback layup shot', 'reverse layup shot', 'running finger roll layup shot',
              'running layup shot', 'running reverse layup shot', 'tip layup shot'),
    'dunk': ('cutting dunk shot', 'driving dunk shot', 'driving reverse dunk shot', 'dunk shot',
             'putback dunk shot', 'reverse dunk shot', 'running dunk shot', 'running reverse dunk shot', 'tip dunk shot'),
    'turnaround': ('turnaround bank hook shot', 'turnaround bank shot', 'turnaround fadeaway bank jump shot',
                   'turnaround fadeaway shot', 'turnaround hook shot', 'turnaround jump shot'),
    'alley oop': ('alley oop dunk shot', 'alley oop layup shot', 'running alley oop dunk shot', 'running alley oop layup shot'),
    'hook': ('driving bank hook shot', 'driving hook shot', 'hook bank shot', 'hook shot'),
    'floating': ('driving floating bank jump shot', 'driving floating jump shot', 'floating jump shot'),
    'step back': ('step back bank jump shot', 'step back jump shot'),
}
RAW_TO_CATEGORY = {raw: category for category, labels in RAW_ACTION_GROUPS.items() for raw in labels}


def group_action(raw):
    if not isinstance(raw, str):
        raise ValueError('Shot action must be a known source label.')
    normalized = raw.strip().lower()
    if normalized not in RAW_TO_CATEGORY:
        raise ValueError(f'Unknown source shot action: {raw!r}.')
    return RAW_TO_CATEGORY[normalized]


def group_period(value):
    """Regulation periods remain 1–4; every overtime period is category 5."""
    if isinstance(value, bool):
        raise ValueError('Period must be an integer from 1 through 10.')
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError('Period must be an integer from 1 through 10.') from None
    if not number.is_integer() or not 1 <= number <= 10:
        raise ValueError('Period must be an integer from 1 through 10.')
    return min(int(number), 5)
