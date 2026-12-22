"""Animações dos artigos "Consistência" e "Durabilidade", feitas com Manim (https://www.manim.community).

Cada cena é um passo a passo clicável, feito com Manim Slides (https://manim-slides.eertmans.be).
Para gerar (precisa de: pip install manim manim-slides):

    manim render -qh _animacoes/consistencia_durabilidade.py ReplicaAtrasada CommitEQueda
    manim-slides convert ReplicaAtrasada assets/slides/consistencia/replica-atrasada.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
    manim-slides convert CommitEQueda assets/slides/durabilidade/commit-e-queda.html -ccdn_url=../../vendor/reveal.js -creveal_theme=white -cbackground_color=white -ccontrols=true -cprogress=true -cslide_number=true -cloop=false -ccontrols_tutorial=false
"""
from manim import *
from manim_slides import Slide

config.background_color = WHITE

AZUL = "#2b59c3"
AZUL_CLARO = "#dbe4f7"
TINTA = "#1f2430"
CINZA = "#8a93a6"
CINZA_CLARO = "#eef0f4"
AMARELO = "#e0a400"
LARANJA = "#c2410c"
LARANJA_CLARO = "#fde2d4"
FONTE = "DejaVu Sans"


def texto(s, tamanho=28, cor=TINTA, **kw):
    return Text(s, font=FONTE, font_size=tamanho, color=cor, **kw)


def caixa(largura, altura, borda=AZUL, fundo=AZUL_CLARO):
    return Rectangle(width=largura, height=altura, stroke_color=borda, stroke_width=4,
                     fill_color=fundo, fill_opacity=1)


class No(VGroup):
    """Uma caixa com nome em cima e um valor dentro."""

    def __init__(self, nome, valor, largura=3.0, altura=1.2):
        super().__init__()
        self.caixa = caixa(largura, altura)
        self.nome = texto(nome, 26, AZUL, weight=BOLD).next_to(self.caixa, UP, buff=0.18)
        self.valor = texto(valor, 30, weight=BOLD).move_to(self.caixa)
        self.add(self.caixa, self.nome, self.valor)

    def muda(self, valor, cor=TINTA, tamanho=30):
        return Transform(self.valor, texto(valor, tamanho, cor, weight=BOLD).move_to(self.caixa))


class Passo(Slide):
    def comeca(self, titulo, legenda):
        self.play(Write(texto(titulo, 34, weight=BOLD).to_edge(UP, buff=0.45)), run_time=0.8)
        self.legenda = texto(legenda, 26).to_edge(DOWN, buff=0.55)

    def troca(self, s, cor=TINTA):
        return Transform(self.legenda, texto(s, 26, cor).to_edge(DOWN, buff=0.55))


def seta(a, b, cor=AZUL):
    return Arrow(a, b, buff=0.15, color=cor, stroke_width=6, max_tip_length_to_length_ratio=0.12)


class ReplicaAtrasada(Passo):
    def construct(self):
        self.comeca("Ler logo depois de gravar", "Um primário recebe as gravações e copia tudo para uma réplica.")
        prog = No("", "programa", 2.6, 1.0).move_to(LEFT * 4.6 + DOWN * 0.2)
        prim = No("primário", "saldo = 500").move_to(RIGHT * 1.6 + UP * 1.5)
        rep = No("réplica", "saldo = 500").move_to(RIGHT * 1.6 + DOWN * 1.7)
        self.play(FadeIn(prog), FadeIn(prim), FadeIn(rep), FadeIn(self.legenda))
        self.next_slide()

        s1 = seta(prog.caixa.get_right(), prim.caixa.get_left())
        self.play(GrowArrow(s1), prim.muda("saldo = 400", LARANJA),
                  self.troca("O programa grava 400 no primário, e o COMMIT responde OK."), run_time=0.9)
        self.next_slide()

        copia = DashedLine(prim.caixa.get_bottom(), rep.nome.get_top() + UP * 0.08, color=CINZA, stroke_width=4, dash_length=0.15)
        atraso = texto("cópia ainda a caminho", 22, CINZA).next_to(copia, RIGHT, buff=0.2)
        self.play(Create(copia), FadeIn(atraso), prim.muda("saldo = 400"),
                  self.troca("A cópia para a réplica ainda não chegou."), run_time=0.8)
        self.next_slide()

        s2 = seta(rep.caixa.get_left(), prog.caixa.get_right() + DOWN * 0.25, LARANJA)
        self.play(GrowArrow(s2), rep.caixa.animate.set_stroke(LARANJA).set_fill(LARANJA_CLARO),
                  self.troca("Logo em seguida, ele lê na réplica... e recebe 500.", LARANJA), run_time=0.9)
        self.next_slide()

        self.play(self.troca("Os dados estão certos no primário. A leitura é que veio velha."), run_time=0.7)
        self.next_slide()

        self.play(FadeOut(s2), rep.muda("saldo = 400"), rep.caixa.animate.set_stroke(AZUL).set_fill(AZUL_CLARO),
                  FadeOut(atraso), copia.animate.set_color(AZUL),
                  self.troca("A cópia chega, e a réplica passa a mostrar 400."), run_time=0.9)
        self.next_slide()

        s3 = seta(rep.caixa.get_left(), prog.caixa.get_right() + DOWN * 0.25)
        self.play(GrowArrow(s3), self.troca("Uma nova leitura já recebe 400. Isso é consistência eventual."), run_time=0.8)
        self.next_slide()

        self.play(FadeOut(s3), FadeOut(s1), self.troca("Para não ver o valor velho: leia do primário logo depois de gravar."), run_time=0.8)
        self.wait(0.5)


class CommitEQueda(Passo):
    def construct(self):
        self.comeca("Onde está o COMMIT quando a energia cai?", "O banco grava o WAL pedindo ao sistema operacional (SO).")
        banco = No("banco", "COMMIT", 2.6, 1.1).move_to(LEFT * 4.6 + UP * 0.6)
        cache = No("cache do SO (memória)", "", 3.4, 1.1).move_to(UP * 0.6)
        disco = No("disco", "", 2.6, 1.1).move_to(RIGHT * 4.6 + UP * 0.6)
        cache.caixa.set_fill(CINZA_CLARO).set_stroke(CINZA)
        self.play(FadeIn(banco), FadeIn(cache), FadeIn(disco), FadeIn(self.legenda))
        self.next_slide()

        # sem fsync
        cenario = texto("Sem fsync", 28, LARANJA, weight=BOLD).next_to(cache, DOWN, buff=0.7)
        self.play(FadeIn(cenario), run_time=0.5)
        reg = texto("WAL", 26, weight=BOLD).move_to(banco.caixa.get_right() + LEFT * 0.4)
        self.play(reg.animate.move_to(cache.caixa), self.troca("O banco chama write(). O registro vai para o cache, na memória."), run_time=0.9)
        self.next_slide()
        ok = texto("OK", 28, LARANJA, weight=BOLD).next_to(banco.caixa, DOWN, buff=0.3)
        self.play(FadeIn(ok), self.troca("O SO responde \"gravado\", e o banco confirma o COMMIT.", LARANJA), run_time=0.8)
        self.next_slide()
        raio = texto("queda de energia", 30, LARANJA, weight=BOLD).next_to(cenario, DOWN, buff=0.35)
        self.play(FadeIn(raio, scale=1.3), FadeOut(reg), cache.caixa.animate.set_stroke(LARANJA),
                  self.troca("A memória se apaga. O disco nunca recebeu o registro.", LARANJA), run_time=0.9)
        self.next_slide()
        self.play(self.troca("O banco tinha dito OK, e a transação sumiu. Isso não é durável.", LARANJA), run_time=0.7)
        self.next_slide()

        # com fsync
        self.play(FadeOut(raio), FadeOut(ok), cache.caixa.animate.set_stroke(CINZA),
                  Transform(cenario, texto("Com fsync", 28, AZUL, weight=BOLD).move_to(cenario)),
                  self.troca("Agora o mesmo COMMIT, com fsync."), run_time=0.7)
        self.next_slide()
        reg = texto("WAL", 26, weight=BOLD).move_to(banco.caixa.get_right() + LEFT * 0.4)
        self.play(reg.animate.move_to(cache.caixa), self.troca("write(): o registro vai para o cache."), run_time=0.8)
        self.next_slide()
        reg2 = reg.copy()
        self.play(reg2.animate.move_to(disco.caixa), disco.caixa.animate.set_fill(AZUL_CLARO),
                  self.troca("fsync(): o banco espera o SO levar o registro até o disco."), run_time=0.9)
        self.next_slide()
        ok = texto("OK", 28, AZUL, weight=BOLD).next_to(banco.caixa, DOWN, buff=0.3)
        self.play(FadeIn(ok), self.troca("Só agora o COMMIT responde OK."), run_time=0.7)
        self.next_slide()
        raio = texto("queda de energia", 30, LARANJA, weight=BOLD).next_to(cenario, DOWN, buff=0.35)
        self.play(FadeIn(raio, scale=1.3), FadeOut(reg),
                  self.troca("A energia cai de novo. O cache se perde, o disco não."), run_time=0.9)
        self.next_slide()
        self.play(FadeOut(raio), self.troca("Ao voltar, o banco relê o WAL do disco e a transação está lá."), run_time=0.8)
        self.wait(0.5)
