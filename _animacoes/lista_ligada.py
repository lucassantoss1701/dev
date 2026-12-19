"""Animações do artigo "Lista ligada", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/lista_ligada.py InserirNoMeio InverterLista
    manim-slides convert InserirNoMeio assets/slides/lista-ligada/inserir-no-meio.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
    manim-slides convert InverterLista assets/slides/lista-ligada/inverter-lista.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
AMARELO = "#e0a400"
LARANJA = "#c2410c"
VERDE = "#2f855a"
FONTE = "DejaVu Sans"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


class No(VGroup):
    """Um nó de lista ligada: [valor | próximo]."""

    def __init__(self, valor, lado=1.05, novo=False, **kw):
        super().__init__(**kw)
        self.caixa_valor = Square(lado, stroke_color=AZUL, stroke_width=4,
                                  fill_color=AZUL if novo else AZUL_CLARO, fill_opacity=0.85 if novo else 1)
        self.caixa_prox = Rectangle(width=lado * 0.62, height=lado, stroke_color=AZUL, stroke_width=4,
                                    fill_color=WHITE, fill_opacity=1)
        self.caixa_prox.next_to(self.caixa_valor, RIGHT, buff=0)
        self.ponto = Dot(self.caixa_prox.get_center(), radius=0.075, color=AZUL)
        self.valor = texto(str(valor), 34, WHITE if novo else TINTA, weight=BOLD).move_to(self.caixa_valor)
        self.add(self.caixa_valor, self.caixa_prox, self.ponto, self.valor)

    def entrada(self):
        return self.caixa_valor.get_left()


def seta(inicio, fim, cor=AZUL):
    return Arrow(inicio, fim, buff=0.06, color=cor, stroke_width=5,
                 max_tip_length_to_length_ratio=0.3, max_stroke_width_to_length_ratio=12)


def liga(a, b, cor=AZUL):
    """Seta do ponto de `a` até a entrada de `b` (um nó ou qualquer mobject)."""
    fim = b.entrada() if isinstance(b, No) else b.get_left()
    return seta(a.ponto.get_center(), fim, cor)


def ponteiro(nome, cor):
    s = Arrow(DOWN * 0.1, UP * 0.6, buff=0, color=cor, stroke_width=6, max_tip_length_to_length_ratio=0.35)
    rot = texto(nome, 26, cor, weight=BOLD).next_to(s, DOWN, buff=0.08)
    return VGroup(s, rot)


def embaixo(p, alvo):
    """Posiciona o ponteiro `p` embaixo de `alvo` (um nó ou um texto)."""
    ref = alvo.caixa_valor if isinstance(alvo, No) else alvo
    return p.next_to(ref, DOWN, buff=0.15)


class InserirNoMeio(Slide):
    def construct(self):
        titulo = texto("Inserir o 30 depois do 20", 34, weight=BOLD).to_edge(UP, buff=0.5)
        self.play(Write(titulo), run_time=0.8)

        y = UP * 1.2
        n10, n20, n40 = No(10), No(20), No(40)
        VGroup(n10, n20, n40).arrange(RIGHT, buff=2.2).move_to(y).shift(LEFT * 0.6)
        nil = texto("nil", 26, CINZA).next_to(n40, RIGHT, buff=0.9)
        s1, s2, s3 = liga(n10, n20), liga(n20, n40), liga(n40, nil)
        head = texto("head", 24, AZUL, weight=BOLD).next_to(n10.caixa_valor, UP, buff=0.55)
        seta_head = seta(head.get_bottom(), n10.caixa_valor.get_top())

        legenda = texto("Na lista, o 20 aponta para o 40. O 30 precisa entrar entre eles.", 26).to_edge(DOWN, buff=0.6)

        def troca(s):
            return Transform(legenda, texto(s, 26).to_edge(DOWN, buff=0.6))

        self.play(LaggedStart(*[FadeIn(n, shift=UP * 0.2) for n in (n10, n20, n40)], lag_ratio=0.15),
                  FadeIn(head), FadeIn(seta_head))
        self.play(GrowArrow(s1), GrowArrow(s2), GrowArrow(s3), FadeIn(nil), FadeIn(legenda))
        self.next_slide()

        atual = embaixo(ponteiro("atual", AMARELO), n10)
        self.play(FadeIn(atual, shift=UP * 0.2),
                  troca("Primeiro é preciso achar o nó anterior. atual = head, o 10"), run_time=0.7)
        self.next_slide()

        self.play(troca("10 não é o 20: atual = atual.Proximo"), run_time=0.6)
        self.play(s1.animate.set_color(AMARELO), run_time=0.3)
        self.play(atual.animate.next_to(n20.caixa_valor, DOWN, buff=0.15), run_time=0.8)
        self.play(s1.animate.set_color(AZUL), troca("Achou o 20. Esse é o nó anterior."), run_time=0.5)
        self.next_slide()

        novo = No(30, novo=True).move_to(DOWN * 0.9 + (n20.get_center() + n40.get_center()) / 2 * RIGHT)
        rot_novo = texto("novo", 22, AZUL, weight=BOLD).next_to(novo, DOWN, buff=0.15)
        self.play(FadeIn(novo, shift=UP * 0.3), FadeIn(rot_novo), troca("Cria o nó novo com o 30. Ninguém aponta para ele ainda."),
                  run_time=0.8)
        self.next_slide()

        passo1 = seta(novo.ponto.get_center(), n40.caixa_valor.get_bottom(), LARANJA)
        self.play(troca("1. novo.Proximo = atual.Proximo   (o 30 aponta para o 40)"), run_time=0.6)
        self.play(GrowArrow(passo1), run_time=0.8)
        self.next_slide()

        passo2 = seta(n20.ponto.get_center(), novo.entrada(), LARANJA)
        self.play(troca("2. atual.Proximo = novo   (o 20 aponta para o 30)"), run_time=0.6)
        self.play(ReplacementTransform(s2, passo2), run_time=0.9)
        self.next_slide()

        self.play(troca("Pronto. Nenhum item foi deslocado: só dois ponteiros mudaram."),
                  FadeOut(atual), FadeOut(rot_novo), run_time=0.6)
        # Endireita a lista para mostrar o resultado
        destino = VGroup(n10.copy(), n20.copy(), novo.copy(), n40.copy()).arrange(RIGHT, buff=1.0).move_to(y).shift(LEFT * 0.6)
        self.play(FadeOut(passo1), FadeOut(passo2), FadeOut(s1), FadeOut(s3), run_time=0.4)
        self.play(*[m.animate.move_to(d) for m, d in zip((n10, n20, novo, n40), destino)],
                  nil.animate.next_to(destino[-1], RIGHT, buff=0.9),
                  seta_head.animate.shift(destino[0].get_center() - n10.get_center()),
                  head.animate.shift(destino[0].get_center() - n10.get_center()),
                  run_time=1.0)
        novas = [liga(a, b) for a, b in ((n10, n20), (n20, novo), (novo, n40), (n40, nil))]
        self.play(*[GrowArrow(s) for s in novas], run_time=0.7)
        self.wait(0.5)


class InverterLista(Slide):
    def construct(self):
        titulo = texto("Inverter uma lista ligada", 34, weight=BOLD).to_edge(UP, buff=0.5)
        self.play(Write(titulo), run_time=0.8)

        valores = [1, 2, 3, 4]
        y = UP * 0.6
        nos = [No(v) for v in valores]
        VGroup(*nos).arrange(RIGHT, buff=1.0).move_to(y)
        nil_esq = texto("nil", 26, CINZA).next_to(nos[0], LEFT, buff=0.9)
        nil_dir = texto("nil", 26, CINZA).next_to(nos[-1], RIGHT, buff=0.9)
        setas = [liga(nos[i], nos[i + 1]) for i in range(3)] + [liga(nos[3], nil_dir)]
        head = texto("head", 24, AZUL, weight=BOLD).next_to(nos[0].caixa_valor, UP, buff=0.55)
        seta_head = seta(head.get_bottom(), nos[0].caixa_valor.get_top())

        legenda = texto("Ideia: virar a seta de cada nó para o nó de trás.", 26).to_edge(DOWN, buff=0.6)

        def troca(s):
            return Transform(legenda, texto(s, 26).to_edge(DOWN, buff=0.6))

        self.play(LaggedStart(*[FadeIn(n, shift=UP * 0.2) for n in nos], lag_ratio=0.12), FadeIn(head), FadeIn(seta_head))
        self.play(*[GrowArrow(s) for s in setas], FadeIn(nil_dir), FadeIn(legenda))
        self.next_slide()

        p_ant = embaixo(ponteiro("anterior", LARANJA), nil_esq)
        p_atual = embaixo(ponteiro("atual", AMARELO), nos[0])
        self.play(FadeIn(nil_esq), FadeIn(p_ant, shift=UP * 0.2), FadeIn(p_atual, shift=UP * 0.2), FadeOut(head), FadeOut(seta_head),
                  troca("Começo: anterior = nil e atual = head"), run_time=0.8)
        self.next_slide()

        alvos = [nil_esq] + nos  # para onde cada nó vai apontar depois de virar
        for i in range(4):
            prox_alvo = nos[i + 1] if i < 3 else nil_dir
            p_prox = embaixo(ponteiro("proximo", VERDE), prox_alvo)
            self.play(FadeIn(p_prox, shift=UP * 0.2),
                      troca(f"proximo = atual.Next   (guarda o resto da lista: {'nil' if i == 3 else valores[i + 1]})"),
                      run_time=0.7)
            self.next_slide()

            # vira a seta: o nó atual passa a apontar para o anterior, por cima da lista
            de = nos[i].caixa_prox.get_top()
            para = alvos[i].get_top() + (UP * 0.02)
            if isinstance(alvos[i], No):
                para = alvos[i].caixa_valor.get_top()
            virada = CurvedArrow(de, para, angle=PI * 0.6, color=LARANJA, stroke_width=5, tip_length=0.22)
            self.play(troca("atual.Next = anterior   (vira a seta para trás)"), run_time=0.6)
            self.play(FadeOut(setas[i]), Create(virada), run_time=0.9)
            self.next_slide()

            self.play(troca("anterior = atual  e  atual = proximo   (os dois andam uma casa)"), run_time=0.6)
            novo_atual_alvo = nos[i + 1] if i < 3 else nil_dir
            self.play(p_ant.animate.next_to(nos[i].caixa_valor, DOWN, buff=0.15),
                      p_atual.animate.next_to(novo_atual_alvo if not isinstance(novo_atual_alvo, No) else novo_atual_alvo.caixa_valor,
                                              DOWN, buff=0.15),
                      FadeOut(p_prox), virada.animate.set_color(AZUL), run_time=0.8)
            self.next_slide()

        head = texto("head", 24, AZUL, weight=BOLD).next_to(nos[3].caixa_valor, DOWN, buff=0.85)
        seta_head = seta(head.get_top(), nos[3].caixa_valor.get_bottom())
        self.play(troca("atual chegou em nil: acabou. O novo head é o anterior, o 4."),
                  FadeOut(p_ant), FadeOut(p_atual), run_time=0.6)
        self.play(FadeIn(head), GrowArrow(seta_head), run_time=0.6)
        self.wait(0.5)
