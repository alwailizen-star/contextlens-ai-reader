export interface SamplePageBlock {
  type: 'chapter' | 'heading' | 'paragraph' | 'equation' | 'theorem' | 'example';
  label?: string;
  text: string;
}

export interface SamplePage {
  pageNum: number;
  runningHeader: string;
  blocks: SamplePageBlock[];
}

export const SAMPLE_DOC_ID = 'thomas-calculus-study-sample-14e';
export const SAMPLE_DOC_TITLE = "Thomas' Calculus: Early Transcendentals — Study Sample";
export const SAMPLE_FILE_NAME = 'Thomas_Calculus_Sample.pdf';

export const SAMPLE_PAGES: SamplePage[] = [
  {
    pageNum: 1,
    runningHeader: 'Chapter 3 · Derivatives & The Chain Rule',
    blocks: [
      {
        type: 'chapter',
        label: 'Chapter 3 · Section 3.6',
        text: 'The Chain Rule and Mechanical Motion',
      },
      {
        type: 'paragraph',
        text: 'In engineering mechanics, a dependent quantity often changes indirectly through an intermediate variable. For example, the angular velocity of a flywheel drives the translational speed of a piston through a connecting rod.',
      },
      {
        type: 'theorem',
        label: 'Theorem 2 — The Chain Rule',
        text: 'If $f(u)$ is differentiable at the point $u = g(x)$ and $g(x)$ is differentiable at $x$, then the composite function $(f \\circ g)(x) = f(g(x))$ is differentiable at $x$, and its derivative is given by the product of the derivatives:',
      },
      {
        type: 'equation',
        text: '(f \\circ g)\'(x) = f\'(g(x)) \\cdot g\'(x) \\qquad \\text{or} \\qquad \\frac{dy}{dx} = \\frac{dy}{du} \\cdot \\frac{du}{dx}',
      },
      {
        type: 'paragraph',
        text: 'Notice how the Leibniz notation resembles fraction cancellation, yet strictly represents the limit of a product of difference quotients as $\\Delta x \\to 0$. Maintaining dimensional consistency confirms that units match on both sides.',
      },
      {
        type: 'example',
        label: 'Example 1 · Harmonic Vibration',
        text: 'A damped spring-mass oscillator has displacement $x(t) = A e^{-0.2t} \\cos(4t)$ in meters, where $t$ is time in seconds. Applying the Product Rule together with the Chain Rule yields the instantaneous velocity $v(t) = \\frac{dx}{dt}$.',
      },
      {
        type: 'equation',
        text: 'v(t) = A e^{-0.2t}\\bigl(-0.2\\cos(4t) - 4\\sin(4t)\\bigr) \\; \\frac{\\text{m}}{\\text{s}}',
      },
    ],
  },
  {
    pageNum: 2,
    runningHeader: 'Chapter 5 · Integration & Work Applications',
    blocks: [
      {
        type: 'chapter',
        label: 'Chapter 5 · Section 5.3 & 6.5',
        text: 'The Definite Integral and Work Done by a Variable Force',
      },
      {
        type: 'paragraph',
        text: 'When a mechanical force $F(x)$ varies continuously along a straight path from $x = a$ to $x = b$, the total work $W$ cannot be computed by multiplying a single force by distance. Instead, we partition the interval into subintervals of width $\\Delta x_{k}$ and take the limit of the Riemann sum.',
      },
      {
        type: 'theorem',
        label: 'Definition — Work by a Variable Force',
        text: 'The work done by a variable force $F(x)$ directed along the $x$-axis from $x = a$ to $x = b$ is the definite integral:',
      },
      {
        type: 'equation',
        text: 'W = \\lim_{\\|P\\| \\to 0} \\sum_{k=1}^{n} F(c_{k}) \\Delta x_{k} = \\int_{a}^{b} F(x)\\,dx',
      },
      {
        type: 'paragraph',
        text: 'By the Fundamental Theorem of Calculus, if $F$ is continuous on $[a, b]$ and $G$ is any antiderivative such that $G\'(x) = F(x)$, then evaluating the definite integral simplifies directly to $W = G(b) - G(a)$.',
      },
      {
        type: 'example',
        label: 'Example 2 · Compressing a Linear Helical Spring',
        text: 'According to Hooke\'s Law, the force required to stretch or compress a spring by $x$ meters beyond its natural length is $F(x) = kx$, where $k$ is the spring constant measured in $\\text{N}/\\text{m}$. The elastic potential energy stored from $0$ to $d$ is:',
      },
      {
        type: 'equation',
        text: 'W = \\int_{0}^{d} kx\\,dx = \\frac{1}{2}kd^{2} \\; \\text{J}',
      },
      {
        type: 'paragraph',
        text: 'Here $1\\,\\text{J} = 1\\,\\text{N}\\cdot\\text{m}$. The same integral framework calculates fluid pumping work, center of mass, and moment of inertia $I = \\int r^{2}\\,dm$ for rotating shafts and turbine discs.',
      },
    ],
  },
  {
    pageNum: 3,
    runningHeader: 'Chapter 14 · Partial Derivatives & Gradient Vectors',
    blocks: [
      {
        type: 'chapter',
        label: 'Chapter 14 · Section 14.5',
        text: 'Directional Derivatives and the Gradient Vector',
      },
      {
        type: 'paragraph',
        text: 'In heat transfer and fluid mechanics, scalar fields such as temperature $T(x, y, z)$ or pressure $p(x, y, z)$ depend on multiple spatial coordinates simultaneously. Holding all coordinates except one constant yields a partial derivative.',
      },
      {
        type: 'theorem',
        label: 'Definition — The Gradient Vector',
        text: 'The gradient of a differentiable scalar function $f(x, y, z)$ is the vector field $\\nabla f$ formed by its partial derivatives with respect to each coordinate axis:',
      },
      {
        type: 'equation',
        text: '\\nabla f(x, y, z) = \\frac{\\partial f}{\\partial x}\\mathbf{i} + \\frac{\\partial f}{\\partial y}\\mathbf{j} + \\frac{\\partial f}{\\partial z}\\mathbf{k}',
      },
      {
        type: 'paragraph',
        text: 'The directional derivative $D_{\\mathbf{u}}f = \\nabla f \\cdot \\mathbf{u}$ measures the rate of change of $f$ in the direction of a unit vector $\\mathbf{u}$. Because $\\nabla f \\cdot \\mathbf{u} = \\|\\nabla f\\|\\cos\\theta$, the function increases most rapidly in the direction of $\\nabla f$ and decreases most rapidly in the direction of $-\\nabla f$.',
      },
      {
        type: 'example',
        label: 'Engineering Connection · Fourier\'s Law of Heat Conduction',
        text: 'Thermal energy flows from regions of higher temperature toward lower temperature perpendicular to isothermal surfaces. Fourier\'s law expresses the heat flux vector $\\mathbf{q}$ directly in terms of the temperature gradient:',
      },
      {
        type: 'equation',
        text: '\\mathbf{q} = -k\\,\\nabla T \\qquad \\left(\\frac{\\text{W}}{\\text{m}^{2}}\\right)',
      },
      {
        type: 'paragraph',
        text: 'The negative sign guarantees that heat flows down the temperature gradient, while the thermal conductivity $k$ scales the flux magnitude according to the solid material properties.',
      },
    ],
  },
];

export const SAMPLE_FULL_TEXT = SAMPLE_PAGES.map(
  (p) =>
    `[Page ${p.pageNum}] ${p.runningHeader}\n` +
    p.blocks.map((b) => (b.label ? `${b.label}: ${b.text}` : b.text)).join('\n'),
).join('\n\n');
