/* =========================
   Icons
   ========================= */

// One set with one look: outline icons drawn with a 1.5px line that stays 1.5px at every size, with round
// ends, in the colour of the text around them. There are two sizes: 12 inside diagram nodes and 16
// everywhere else.

type Size = 12 | 16 | 20

const Icon = ({ size = 16, viewBox = '0 0 24 24', children }: { size?: Size; viewBox?: string; children: React.ReactNode }) => (
  <svg className="icon" width={size} height={size} viewBox={viewBox} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

type Props = { size?: Size }

export const MarkIcon = ({ size }: Props) => (
  <Icon size={size} viewBox="0 0 32 32">
    <rect x="3" y="3" width="10" height="8" rx="2" />
    <rect x="19" y="3" width="10" height="8" rx="2" />
    <rect x="19" y="21" width="10" height="8" rx="2" />
    <path d="M13 7h6M8 11v6a4 4 0 0 0 4 4h7" />
  </Icon>
)

// The flat line of the plus and the minus of a folder. The upright line is the stem of the tree, drawn with the tree, so the sign and the tree are one
// line. It is a border, like the lines of the tree, so both are drawn at the same width on every screen. An icon drawn as a picture is not.
export const ToggleIcon = () => <span className="toggle" aria-hidden="true" />

export const SettingsIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Icon>
)

export const BackIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M19 12H5" />
    <path d="M12 19l-7-7 7-7" />
  </Icon>
)

export const UndoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
  </Icon>
)

export const RedoIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M21 7v6h-6" />
    <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
  </Icon>
)

export const PlusIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)

export const ChevronRightIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 6l6 6-6 6" />
  </Icon>
)

export const SearchIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="11" cy="11" r="6" />
    <path d="M20 20l-4.5-4.5" />
  </Icon>
)

export const ChevronDownIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6 9l6 6 6-6" />
  </Icon>
)

export const DashedLineIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3 12h4M10 12h4M17 12h4" />
  </Icon>
)

export const StraightLineIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 18L20 6" />
  </Icon>
)

export const ElbowLineIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 18h8V6h8" />
  </Icon>
)

export const PanelIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
    <path className="pane-fill" d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4z" fill="currentColor" stroke="none" />
  </Icon>
)

export const AlignIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 4v16M8 8h12M8 12h7M8 16h10" />
  </Icon>
)

export const DistributeIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 4v16M20 4v16" />
    <rect x="9" y="8" width="6" height="8" rx="1.5" />
  </Icon>
)

export const SizeIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <path d="M9 15l6-6M11 9h4v4" />
  </Icon>
)

// Group, which is two boxes inside a dashed frame, and Ungroup, the same two boxes with no frame.
export const GroupIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" />
    <rect x="7" y="7" width="5" height="5" rx="1" />
    <rect x="12" y="12" width="5" height="5" rx="1" />
  </Icon>
)

export const UngroupIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="4" y="4" width="7" height="7" rx="1" />
    <rect x="13" y="13" width="7" height="7" rx="1" />
  </Icon>
)

// Arrange the whole diagram, and Arrange Selection, which is the same picture inside a dashed frame.
export const ArrangeIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="3" width="8" height="6" rx="1.5" />
    <rect x="14" y="3" width="7" height="6" rx="1.5" />
    <rect x="14" y="15" width="7" height="6" rx="1.5" />
    <path d="M11 6h3M7 9v6a3 3 0 0 0 3 3h4" />
  </Icon>
)

export const ArrangeSelectionIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="2.5" y="2.5" width="19" height="19" rx="2" strokeDasharray="2 3" />
    <rect x="6" y="6" width="5" height="4" rx="1" />
    <rect x="13" y="14" width="5" height="4" rx="1" />
    <path d="M11 8h2a1 1 0 0 1 1 1v5" />
  </Icon>
)

// Elements that are on no diagram: a tray that holds them until they are placed.
export const UnplacedIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" />
    <path d="M4 13h4.5l1 2.5h5l1-2.5H20" />
  </Icon>
)

export const GridIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="4" y="4" width="6" height="6" rx="1" />
    <rect x="14" y="4" width="6" height="6" rx="1" />
    <rect x="4" y="14" width="6" height="6" rx="1" />
    <rect x="14" y="14" width="6" height="6" rx="1" />
  </Icon>
)

export const ListIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </Icon>
)

export const FolderIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
  </Icon>
)

export const DocumentIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" />
  </Icon>
)

export const MoreIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="19" cy="12" r="1" fill="currentColor" />
  </Icon>
)

export const GripIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="9" cy="7" r="1" fill="currentColor" />
    <circle cx="15" cy="7" r="1" fill="currentColor" />
    <circle cx="9" cy="12" r="1" fill="currentColor" />
    <circle cx="15" cy="12" r="1" fill="currentColor" />
    <circle cx="9" cy="17" r="1" fill="currentColor" />
    <circle cx="15" cy="17" r="1" fill="currentColor" />
  </Icon>
)

export const TemplateIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 5l-4 14" />
  </Icon>
)

// The panel at the left, as the one at the right is PanelIcon.
export const SidebarIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
    <path className="pane-fill" d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4z" fill="currentColor" stroke="none" />
  </Icon>
)

export const ZoomOutIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M5 12h14" />
  </Icon>
)

export const PresentIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4" width="18" height="12" rx="1" />
    <path d="M12 16v4M8 20h8" />
    <path d="M10.5 8.5v3l3-1.5z" />
  </Icon>
)

export const HandIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v6.5M8 13l-1.6-2.2a1.5 1.5 0 0 0-2.4 1.8L7 17c1.2 2.5 3 4 6 4 3.5 0 5-2 5-5.5V12" />
  </Icon>
)

export const FitIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
)

export const CloseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
)

export const CheckIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
)


/* =========================
   Element and diagram icons
   ========================= */

// A class: a box with its name, attributes and operations in three parts.
export const ClassIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="4" y="3" width="16" height="18" rx="2" />
    <path d="M4 9h16M4 15h16" />
  </Icon>
)

export const ActorIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="12" cy="6" r="3" />
    <path d="M12 9v7M6 12h12M12 16l-4 5M12 16l4 5" />
  </Icon>
)

export const UseCaseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <ellipse cx="12" cy="12" rx="9" ry="6" />
  </Icon>
)

// A system boundary: a frame with a name at the top.
export const BoundaryIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4" width="18" height="16" rx="1" />
    <path d="M8 8h8" />
  </Icon>
)

export const BlockIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="6" width="18" height="12" rx="2" />
  </Icon>
)

export const ComponentIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="6" y="4" width="15" height="16" rx="2" />
    <path d="M3 9h6M3 15h6" />
  </Icon>
)

export const DatabaseIcon = ({ size }: Props) => (
  <Icon size={size}>
    <ellipse cx="12" cy="6" rx="8" ry="3" />
    <path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
  </Icon>
)

export const ScreenIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M9 20h6M12 16v4" />
  </Icon>
)

export const ExternalIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="6" width="18" height="12" rx="2" strokeDasharray="3 3" />
  </Icon>
)

// A diagram is drawn as a small picture of what it holds: boxes joined by a line, layers, or an oval and a figure.
export const ClassDiagramIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3" y="3" width="8" height="7" rx="1" />
    <rect x="13" y="14" width="8" height="7" rx="1" />
    <path d="M7 10v4h6" />
  </Icon>
)

export const ArchitectureDiagramIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 3l9 4.5-9 4.5-9-4.5zM3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5" />
  </Icon>
)

export const UseCaseDiagramIcon = ({ size }: Props) => (
  <Icon size={size}>
    <circle cx="5" cy="7" r="2" />
    <path d="M5 9v4M2 11h6M5 13l-2 4M5 13l2 4" />
    <ellipse cx="16" cy="12" rx="6" ry="4" />
  </Icon>
)

export const SequenceDiagramIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M6 4v17M18 4v17M6 10h12M18 16H6" />
    <path d="M15 8l3 2-3 2M9 14l-3 2 3 2" />
  </Icon>
)


// The icons of the inspector: how the parts of a part are laid out, lined up and spaced. The lining up icons are drawn for a column and are turned for a row.
export const FreeLayoutIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3.5" y="4" width="9" height="7" rx="1.5" />
    <rect x="11.5" y="13" width="9" height="7" rx="1.5" />
  </Icon>
)

export const RowLayoutIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3.5" y="6" width="4.5" height="12" rx="1" />
    <rect x="9.75" y="6" width="4.5" height="12" rx="1" />
    <rect x="16" y="6" width="4.5" height="12" rx="1" />
  </Icon>
)

export const ColumnLayoutIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="6" y="3.5" width="12" height="4.5" rx="1" />
    <rect x="6" y="9.75" width="12" height="4.5" rx="1" />
    <rect x="6" y="16" width="12" height="4.5" rx="1" />
  </Icon>
)

export const AlignStartIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 3.5v17" />
    <rect x="8" y="6.5" width="12" height="4" rx="1" />
    <rect x="8" y="13.5" width="8" height="4" rx="1" />
  </Icon>
)

export const AlignCenterIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M12 3.5v17" />
    <rect x="5" y="6.5" width="14" height="4" rx="1" />
    <rect x="8" y="13.5" width="8" height="4" rx="1" />
  </Icon>
)

export const AlignEndIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M20 3.5v17" />
    <rect x="4" y="6.5" width="12" height="4" rx="1" />
    <rect x="8" y="13.5" width="8" height="4" rx="1" />
  </Icon>
)

export const AlignStretchIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 3.5v17M20 3.5v17" />
    <rect x="7.5" y="6.5" width="9" height="4" rx="1" />
    <rect x="7.5" y="13.5" width="9" height="4" rx="1" />
  </Icon>
)

export const GapIcon = ({ size }: Props) => (
  <Icon size={size}>
    <path d="M4 5v14M20 5v14" />
    <path d="M9 12h6M11 10l-2 2 2 2M13 10l2 2-2 2" />
  </Icon>
)

export const PaddingIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    <rect x="8" y="8" width="8" height="8" rx="1" />
  </Icon>
)

export const LockIcon = ({ size }: Props) => (
  <Icon size={size}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
)
